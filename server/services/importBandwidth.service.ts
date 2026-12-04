import { AsyncLocalStorage } from "node:async_hooks";
import mongoose from "mongoose";
import { toByteBigInt } from "../utils/byteSize.util.js";
import { FREE_PLAN } from "../config/plans.js";

export const IMPORT_CYCLE_MS = 31 * 86400000;
export const DEFAULT_IMPORT_LIMIT = FREE_PLAN.importInBytes;
const BLOCK = 4 * 1024 * 1024;
const Long = mongoose.mongo.Long;
type Actor = { _id: unknown; createdAt?: Date; maxImportBandwidthInBytes?: unknown };
type Counter = { _id: string; charged: mongoose.mongo.Long; expiresAt: Date };
const context = new AsyncLocalStorage<Actor>();
const counters = () => mongoose.connection.db!.collection<Counter>("import_bandwidth_counters");
async function accountingTransaction(work: (session: mongoose.ClientSession) => Promise<void>) {
  for (let attempt = 0; ; attempt++) {
    try { await mongoose.connection.transaction(work, { writeConcern: { w: "majority" } }); return; }
    catch (error) { if (error.code !== 11000 || attempt >= 2) throw error; }
  }
}
export class ImportBandwidthError extends Error { readonly status = 403; readonly code = "IMPORT_BANDWIDTH_EXHAUSTED"; }
export function importWindows(actor: Actor, now = Date.now()) {
  const anchor = actor.createdAt ? new Date(actor.createdAt).getTime() : new mongoose.Types.ObjectId(String(actor._id)).getTimestamp().getTime();
  if (!Number.isFinite(anchor) || anchor > now) throw new Error("Import cycle anchor is invalid.");
  const cycle = Math.floor((now - anchor) / IMPORT_CYCLE_MS);
  return { userKey: `user:${actor._id}:${cycle}`, userReset: new Date(anchor + (cycle + 1) * IMPORT_CYCLE_MS) };
}
function limit(value: unknown): bigint {
  const bytes = toByteBigInt(value);
  if (bytes === null || bytes < 0n || bytes > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Invalid import bandwidth limit.");
  return bytes;
}
function userImportLimit(actor: Actor) { return limit(actor.maxImportBandwidthInBytes ?? DEFAULT_IMPORT_LIMIT); }
function charged(record: Counter | null) { return limit(record?.charged ?? 0); }
export function runWithImportBandwidth<T>(actor: Actor, work: () => T): T { return context.run(actor, work); }
export async function getImportBandwidth(actor: Actor) {
  const windows = importWindows(actor);
  const user = await counters().findOne({ _id: windows.userKey });
  const maximum = userImportLimit(actor); const used = charged(user);
  const available = maximum > used ? maximum - used : 0n;
  return { maximumInBytes: maximum.toString(), usedInBytes: used.toString(), availableInBytes: available.toString(),
    resetsAt: windows.userReset.toISOString(), canImport: available > 0n,
    message: available === 0n ? "Your import allowance is exhausted. It renews on the date shown below." : "" };
}

/** Precharge bounded blocks before forwarding. Crashes retain the unused block
 * conservatively; normal teardown returns only bytes never handed to the uploader. */
export function createImportByteMeter() {
  const actor = context.getStore();
  if (!actor) return null;
  let remaining = 0; let keys: string[] = []; let closed = false;
  const release = async () => {
    if (!remaining) return;
    const refund = remaining; const refundKeys = keys;
    await accountingTransaction(async (session) => {
      for (const key of refundKeys) {
        const result = await counters().updateOne({ _id: key, charged: { $gte: Long.fromNumber(refund) } }, { $inc: { charged: Long.fromNumber(-refund) } }, { session });
        if (!result.matchedCount) throw new Error("Import allowance settlement failed.");
      }
    });
    remaining = 0;
  };
  return {
    async consume(size: number) {
      if (closed || !Number.isSafeInteger(size) || size < 0 || size > BLOCK) throw new Error("Invalid import accounting chunk.");
      const currentWindow = importWindows(actor);
      if (remaining && keys[0] !== currentWindow.userKey) await release();
      if (size > remaining) {
        await release();
        const window = importWindows(actor); let reserved = 0;
        await accountingTransaction(async (session) => {
          const specs = [{ key: window.userKey, cap: userImportLimit(actor), end: window.userReset }];
          reserved = BLOCK;
          for (const spec of specs) {
            await counters().updateOne({ _id: spec.key }, { $setOnInsert: { charged: Long.ZERO, expiresAt: new Date(spec.end.getTime() + 400 * 86400000) } }, { upsert: true, session });
            const record = await counters().findOne({ _id: spec.key }, { session });
            const available = spec.cap > charged(record) ? spec.cap - charged(record) : 0n;
            reserved = Math.min(reserved, Number(available));
          }
          if (reserved < size) throw new ImportBandwidthError("Import transfer allowance is exhausted. Partial transfers still count toward your allowance.");
          for (const spec of specs) {
            const result = await counters().updateOne({ _id: spec.key, charged: { $lte: Long.fromBigInt(spec.cap - BigInt(reserved)) } }, { $inc: { charged: Long.fromNumber(reserved) } }, { session });
            if (!result.matchedCount) throw new ImportBandwidthError("Import transfer allowance is exhausted.");
          }
        });
        remaining = reserved; keys = [window.userKey];
      }
      remaining -= size;
    },
    async close() { if (closed) return; closed = true; await release(); },
  };
}
