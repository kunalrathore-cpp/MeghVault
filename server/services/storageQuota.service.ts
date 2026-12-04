import { activeStorageProvider, recordProvider } from "./storageProvider.service.js";
import { createStorageWriteStream } from "./objectStorage.service.js";
import mongoose, { type ClientSession } from "mongoose";
import { addAbortSignal, Transform } from "node:stream";
import File from "../models/file.model.js";
import { toByteBigInt } from "../utils/byteSize.util.js";
import { UploadError } from "../utils/uploadLimit.util.js";
import { createFileSizeGuard } from "../utils/uploadLimit.util.js";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { rm } from "node:fs/promises";
import path from "node:path";
import { objectStorageEnabled, fileKey, inspectObject, copyObject, deleteObject } from "./objectStorage.service.js";
const Long = mongoose.mongo.Long;

const LEASE_MS = 120_000;
const HEARTBEAT_MS = 30_000;
export class StorageQuotaError extends UploadError {
  constructor(message = "There is not enough available storage in this account. Free up space and try again.") { super(507, message); }
}
function db() {
  if (!mongoose.connection.db) throw new Error("Database is not ready.");
  return mongoose.connection.db;
}
function bytes(value: unknown): bigint {
  const result = toByteBigInt(value);
  if (result === null) throw new UploadError(503, "Your storage information is unavailable. Please try again later.");
  return result;
}
function objectId(id: unknown) { return new mongoose.Types.ObjectId(String(id)); }

export async function getStorageSummary(user: { _id: unknown; rootDirId: unknown; maxStorageInBytes?: unknown }, session?: ClientSession) {
  const maximum = bytes(user.maxStorageInBytes);
  const root = await db().collection("directories").findOne(
    { _id: objectId(user.rootDirId), userId: objectId(user._id) }, { projection: { size: 1 }, session },
  );
  if (!root) throw new UploadError(404, "Your drive folder could not be found.");
  const used = bytes(root.size);
  const pending = await db().collection("storage_reservations").aggregate([
    { $match: { userId: objectId(user._id), expiresAt: { $gt: new Date() } } },
    { $group: { _id: null, bytes: { $sum: "$bytes" } } },
  ], { session }).next();
  const reserved = bytes(pending?.bytes ?? 0);
  const available = maximum > used ? maximum - used : 0n;
  return {
    ownerId: String(user._id), maximumInBytes: maximum.toString(), usedInBytes: used.toString(),
    availableInBytes: available.toString(), reservedInBytes: reserved.toString(),
    availableForUploadInBytes: (available > reserved ? available - reserved : 0n).toString(),
  };
}

/** Lock both policy and cached root size so reservations and root mutations cannot race. */
export async function lockAccount(userId: mongoose.Types.ObjectId, session: ClientSession) {
  const user = await db().collection("users").findOneAndUpdate(
    { _id: userId }, { $inc: { __v: 1 } }, { session, returnDocument: "after" },
  );
  if (!user) throw new UploadError(404, "User not found.");
  const root = await db().collection("directories").updateOne(
    { _id: user.rootDirId, userId }, { $inc: { __v: 1 } }, { session },
  );
  if (!root.matchedCount) throw new UploadError(404, "Your drive folder could not be found.");
  return user;
}

export async function reserveStorage(ownerId: unknown, maxFileBytes: number, expected?: number) {
  if (!Number.isSafeInteger(maxFileBytes) || maxFileBytes < 0) throw new UploadError(503, "Your upload limit is unavailable.");
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 0 || expected > maxFileBytes)) {
    throw new UploadError(413, "File exceeds your account upload limit.");
  }
  const userId = objectId(ownerId);
  const id = new mongoose.Types.ObjectId();
  let reserved = 0;
  await mongoose.connection.transaction(async (session) => {
    const user = await lockAccount(userId, session);
    const summary = await getStorageSummary({ ...user, _id: userId, rootDirId: user.rootDirId }, session);
    const available = BigInt(summary.availableForUploadInBytes);
    if (available <= 0n || (expected !== undefined && BigInt(expected) > available)) throw new StorageQuotaError();
    reserved = expected ?? Number(available < BigInt(maxFileBytes) ? available : BigInt(maxFileBytes));
    await db().collection("storage_reservations").insertOne({
      _id: id, userId, bytes: Long.fromNumber(reserved), expiresAt: new Date(Date.now() + LEASE_MS),
    }, { session });
  });

  const controller = new AbortController();
  let released = false;
  let committed = false;
  let heartbeat: Promise<void> | undefined;
  const timer = setInterval(() => {
    if (heartbeat || released) return;
    heartbeat = (async () => {
      try {
        const result = await db().collection("storage_reservations").updateOne(
          { _id: id, expiresAt: { $gt: new Date() } }, { $set: { expiresAt: new Date(Date.now() + LEASE_MS) } },
        );
        if (!result.matchedCount) controller.abort(new StorageQuotaError("The upload reservation expired. Please retry."));
      } catch { controller.abort(new UploadError(503, "Could not maintain your upload reservation. Please retry.")); }
      finally { heartbeat = undefined; }
    })();
  }, HEARTBEAT_MS);
  timer.unref();
  let received = 0;
  const guard = addAbortSignal(controller.signal, new Transform({
    highWaterMark: 64 * 1024,
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      callback(received > reserved ? new StorageQuotaError() : null, chunk);
    },
  }));
  return {
    guard,
    signal: controller.signal,
    async commitFile(data: Record<string, any>, actualBytes: number) {
      if (released || controller.signal.aborted) throw new StorageQuotaError("The upload reservation expired. Please retry.");
      if (!Number.isSafeInteger(actualBytes) || actualBytes < 0 || actualBytes > reserved || (!data.storageKey && actualBytes !== received)) throw new StorageQuotaError();
      if (objectStorageEnabled()) {
        const key = fileKey(data._id, data.extension);
        const head = await inspectObject(key);
        if (head.ContentLength !== actualBytes) throw new UploadError(400, "Stored file size verification failed.");
        data = { ...data, storageKey: key, storageProvider: activeStorageProvider() };
      }
      const file = await mongoose.connection.transaction(async (session) => {
        const user = await lockAccount(userId, session);
        const lease = await db().collection("storage_reservations").findOne({ _id: id, userId, expiresAt: { $gt: new Date() } }, { session });
        if (!lease) throw new StorageQuotaError("The upload reservation expired. Please retry.");
        const summary = await getStorageSummary({ ...user, _id: userId, rootDirId: user.rootDirId }, session);
        const used = BigInt(summary.usedInBytes);
        const maximum = BigInt(summary.maximumInBytes);
        if (used + BigInt(actualBytes) > maximum || used + BigInt(summary.reservedInBytes) > maximum) throw new StorageQuotaError();
        const parent = await db().collection("directories").findOne({ _id: objectId(data.parentDirId), userId, isTrashed: { $ne: true } }, { session });
        if (!parent || String(data.userId) !== String(userId)) throw new UploadError(403, "Upload destination is no longer available.");
        const [file] = await File.create([{ ...data, userId, size: BigInt(actualBytes) }], { session });
        await db().collection("storage_reservations").deleteOne({ _id: id }, { session });
        return file;
      });
      committed = true;
      return file;
    },
    async release() {
      released = true;
      clearInterval(timer);
      await heartbeat;
      guard.destroy();
      if (!committed) await db().collection("storage_reservations").deleteOne({ _id: id, userId });
    },
  };
}

/** Count authoritative bytes, then atomically publish the file and release capacity. */
export async function storeFileWithQuota(
  data: Record<string, any>, maxFileBytes: number, expected: number | undefined,
  write: (quotaGuard: Transform) => Promise<number>,
) {
  const lease = await reserveStorage(data.userId, maxFileBytes, expected);
  try {
    const size = await write(lease.guard);
    return await lease.commitFile(data, size);
  } catch (error) {
    if (objectStorageEnabled()) await deleteObject(fileKey(data._id, data.extension));
    throw lease.signal.aborted ? lease.signal.reason : error;
  } finally { await lease.release(); }
}

export async function copyFileWithQuota(source: string, destination: string, data: Record<string, any>, maxFileBytes: number) {
  if (objectStorageEnabled()) {
    const sourceId = /^([a-f0-9]{24})/i.exec(path.basename(source))?.[1];
    const record = sourceId ? await File.findById(sourceId).lean() : null;
    if (record?.storageKey) {
      const actual = Number(record.size);
      const lease = await reserveStorage(data.userId, maxFileBytes, actual);
      const key = fileKey(data._id, data.extension);
      try {
        recordProvider(record.storageProvider);
        await copyObject(record.storageKey, key);
        return await lease.commitFile({ ...data, storageKey: key }, actual);
      } catch (error) { await deleteObject(key); throw error; }
      finally { await lease.release(); }
    }
  }
  let opened = false;
  try {
    return await storeFileWithQuota(data, maxFileBytes, undefined, async (quotaGuard) => {
      const writer = createStorageWriteStream(destination, { flags: "wx", highWaterMark: 64 * 1024 });
      writer.once("open", () => { opened = true; });
      await pipeline(createReadStream(source), createFileSizeGuard(maxFileBytes), quotaGuard, writer);
      return writer.bytesWritten;
    });
  } catch (error) {
    if (opened) await rm(destination, { force: true });
    throw error;
  }
}
