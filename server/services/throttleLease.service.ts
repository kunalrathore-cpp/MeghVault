import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { privateLimitKey } from "./rateLimitStore.service.js";

const LEASE_MS = 120_000;
type LeaseDoc = { _id: string; leases: { id: string; expiresAt: Date }[]; expiresAt: Date };

/** Renewable account semaphore across API replicas. Crashed workers expire automatically. */
export async function acquireThrottleLease(scope: string, key: string, maxConcurrent: number) {
  if (!mongoose.connection.db) throw new Error("Throttle store unavailable");
  const collection = mongoose.connection.db.collection<LeaseDoc>("api_throttle_leases");
  const _id = `${scope}:${privateLimitKey(key)}`;
  const id = randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LEASE_MS);
  const alive = { $filter: { input: { $ifNull: ["$leases", []] }, as: "lease", cond: { $gt: ["$$lease.expiresAt", now] } } };
  const filter = { _id, $expr: { $lt: [{ $size: alive }, maxConcurrent] } };
  const pipeline = [{ $set: { leases: { $concatArrays: [alive, [{ id, expiresAt }]] }, expiresAt } }];
  // MongoDB forbids $expr in upsert predicates. Initialize by unique ID first;
  // the conditional admission remains a separate atomic update.
  try { await collection.updateOne({ _id }, { $setOnInsert: { leases: [], expiresAt } }, { upsert: true, maxTimeMS: 2000, timeoutMS: 2500 }); }
  catch (error) {
    if (error.code !== 11000) throw error;
  }
  const record = await collection.findOneAndUpdate(filter, pipeline, { returnDocument: "after", maxTimeMS: 2000, timeoutMS: 2500 });
  if (!record) return null;
  return {
    async renew() {
      const expiry = new Date(Date.now() + LEASE_MS);
      const result = await collection.updateOne({ _id, "leases.id": id },
        { $set: { "leases.$.expiresAt": expiry, expiresAt: expiry } }, { maxTimeMS: 2000, timeoutMS: 2500 });
      if (result.matchedCount !== 1) throw new Error("Throttle lease lost");
    },
    async release() {
      await collection.updateOne({ _id }, { $pull: { leases: { id } } }, { maxTimeMS: 2000, timeoutMS: 2500 });
    },
  };
}
