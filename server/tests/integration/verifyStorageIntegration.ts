import { activeStorageProvider } from "../../services/storageProvider.service.js";
import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import sharp from "sharp";
import { connectDB } from "../../config/db.js";
import User from "../../models/user.model.js";
import Directory from "../../models/directory.model.js";
import File from "../../models/file.model.js";
import { initiateUpload, completeUpload, abortUpload, cleanExpiredUploads } from "../../services/directUpload.service.js";
import { deleteObject, inspectObject, objectUrl } from "../../services/objectStorage.service.js";
import { deletePhysicalFile } from "../../utils/storagePath.util.js";
import { getStorageSummary } from "../../services/storageQuota.service.js";
import { copyFileWithQuota, storeFileWithQuota } from "../../services/storageQuota.service.js";
import { createStorageWriteStream, fileKey, readStoredFile } from "../../services/objectStorage.service.js";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

// Explicit integration check: creates isolated fixture records and tiny objects, then removes them.
if (!process.argv.includes("--run")) throw new Error("Pass --run to exercise the configured storage bucket and database using temporary fixtures.");
await connectDB();
const userId = new mongoose.Types.ObjectId();
const rootId = new mongoose.Types.ObjectId();
const provider = activeStorageProvider();
const keys = new Set<string>();
const ids: mongoose.Types.ObjectId[] = [];
async function start(actor: any, body: any) {
  const result = await initiateUpload(actor, body);
  const id = new mongoose.Types.ObjectId(result.sessionId); ids.push(id);
  const session = await mongoose.connection.db!.collection("upload_sessions").findOne({ _id: id });
  keys.add(session!.pendingKey); keys.add(session!.finalKey);
  return result;
}
async function putParts(permission: any, bytes: Uint8Array) {
    let response: Response | undefined;
    for (const part of permission.parts) {
      response = await fetch(part.url, { method: "PUT", body: bytes.slice((part.number - 1) * permission.partSize, (part.number - 1) * permission.partSize + (bytes.length > part.size && permission.parts.length === 1 ? bytes.length : part.size)) as BodyInit });
      if (!response.ok) return response;
    }
    return response || new Response(null, { status: 200 });
}
try {
  const actor = await User.create({ _id: userId, email: `r2-fixture-${userId}@example.com`, rootDirId: rootId, authProvider: { emailAuth: true }, maxUploadSize: 1024n, maxStorageInBytes: 100n });
  await Directory.create({ _id: rootId, name: "Object storage integration fixture", userId, parentDirId: null });
  await assert.rejects(() => initiateUpload(actor, { name: "large.bin", size: 1025 }), /upload limit/);
  console.log("PASS: account file-size limit");
  const attempts = await Promise.allSettled([
    start(actor, { name: "fixture.bin", size: 60 }),
    start(actor, { name: "concurrent.bin", size: 60 }),
  ]);
  assert.equal(attempts.filter((attempt) => attempt.status === "fulfilled").length, 1);
  const successful = attempts.find((attempt) => attempt.status === "fulfilled");
  assert.ok(successful?.status === "fulfilled");
  const permission: any = successful.value;
  const preflight = await fetch(permission.parts[0].url, { method: "OPTIONS", headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" } });
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:3000");
  await assert.rejects(() => initiateUpload(actor, { name: "concurrent.bin", size: 60 }), /storage/);
  const wrongActor = { ...actor.toObject(), _id: new mongoose.Types.ObjectId() };
  await assert.rejects(() => completeUpload(wrongActor, permission.sessionId), /not found/);
  console.log("PASS: reserved quota and upload-session ownership");
  const oversized = await putParts(permission, new Uint8Array(61));
  assert.equal(oversized.ok, false, "Storage must reject a body larger than its signed policy");
  const response = await putParts(permission, new Uint8Array(60));
  assert.equal(response.ok, true, await response.text());
  const first: any = await completeUpload(actor, permission.sessionId);
  const second: any = await completeUpload(actor, permission.sessionId);
  assert.equal(first.fileId, second.fileId);
  assert.equal(await File.countDocuments({ userId }), 1);
  const file = await File.findById(first.fileId).lean();
  assert.ok(file?.storageKey);
  assert.equal((await inspectObject(file.storageKey)).ContentLength, 60);
  const download = await fetch(await objectUrl(file.storageKey));
  assert.equal((await download.arrayBuffer()).byteLength, 60);
  console.log("PASS: storage size enforcement, finalization, idempotency, signed download");
  await File.updateOne({ _id: file._id }, { $set: { isTrashed: true, trashedDirectly: true } });
  assert.equal((await getStorageSummary(actor)).usedInBytes, "60");
  await assert.rejects(() => initiateUpload(actor, { name: "bypass.bin", size: 60 }), /storage/);
  console.log("PASS: retained trash cannot bypass storage quota");
  await deletePhysicalFile(file._id, file.extension);
  await File.deleteOne({ _id: file._id });
  assert.equal((await getStorageSummary(actor)).usedInBytes, "0");
  const cancel = await start(actor, { name: "cancel.bin", size: 60 });
  await abortUpload(actor, cancel.sessionId);
  await assert.rejects(() => completeUpload(actor, cancel.sessionId), /cancelled/);
  assert.equal((await getStorageSummary(actor)).reservedInBytes, "0");
  console.log("PASS: permanent deletion and cancellation release quota");
  await assert.rejects(() => initiateUpload(actor, { name: "huge.png", size: 1024 * 1024 + 1, purpose: "profile", contentType: "image/png" }), /1 MB/);
  const forged = await start(actor, { name: "forged.png", size: 3, purpose: "profile", contentType: "image/png" });
  assert.equal((await putParts(forged, new Uint8Array([1, 2, 3]))).ok, true);
  await assert.rejects(() => completeUpload(actor, forged.sessionId), /image type/);
  await abortUpload(actor, forged.sessionId);
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#336699" } }).png().toBuffer();
  const photo = await start(actor, { name: "avatar.png", size: png.length, purpose: "profile", contentType: "image/png" });
  assert.equal((await putParts(photo, png)).ok, true);
  await completeUpload(actor, photo.sessionId);
  const updated = await User.findById(userId);
  assert.ok(updated!.profile?.startsWith(`${provider}:profile/`));
  await assert.rejects(() => initiateUpload(updated, { name: "avatar.png", size: png.length, purpose: "profile", contentType: "image/png" }), /30 seconds/);
  console.log("PASS: image decoding and shared profile cooldown");
  await User.updateOne({ _id: userId }, { $set: { maxUploadSize: 8n * 1024n * 1024n, maxStorageInBytes: 16n * 1024n * 1024n } });
  const preview = await start(actor, { name: "preview.png", size: png.length, contentType: "image/png" });
  assert.equal((await putParts(preview, png)).ok, true);
  const previewResult: any = await completeUpload(actor, preview.sessionId);
  const previewFile = await File.findById(previewResult.fileId).lean();
  assert.equal((await inspectObject(previewFile!.storageKey!)).ContentType, "image/png");
  const previewResponse = await fetch(await objectUrl(previewFile!.storageKey!, "renamed.txt"), { headers: { Origin: "http://localhost:3000" } });
  assert.equal(previewResponse.headers.get("content-type"), "image/png", "Renaming must not change the canonical stored content type");
  assert.equal(previewResponse.headers.get("access-control-allow-origin"), "http://localhost:3000");
  assert.deepEqual(Buffer.from(await previewResponse.arrayBuffer()), png);
  const previewSession = await mongoose.connection.db!.collection("upload_sessions").findOne({ _id: new mongoose.Types.ObjectId(preview.sessionId) });
  await assert.rejects(() => inspectObject(previewSession!.pendingKey));
  // Completed multipart permissions must reject replay.
  assert.equal((await putParts(preview, Buffer.alloc(png.length))).ok, false);
  assert.equal((await inspectObject(previewFile!.storageKey!)).ContentType, "image/png");
  await mongoose.connection.db!.collection("upload_sessions").updateOne({ _id: previewSession!._id }, { $set: { expiresAt: new Date(0) } });
  await cleanExpiredUploads({ sessionIds: ids });
  await assert.rejects(() => inspectObject(previewSession!.pendingKey));
  assert.equal((await inspectObject(previewFile!.storageKey!)).ContentLength, png.length);
  console.log("PASS: stored PNG MIME, anonymous preview CORS, immediate staging cleanup, replay cleanup");
  const importedId = new mongoose.Types.ObjectId();
  const importedKey = fileKey(importedId, ".bin"); keys.add(importedKey);
  const body = Buffer.alloc(6 * 1024 * 1024, 42);
  const imported = await storeFileWithQuota({ _id: importedId, userId, parentDirId: rootId, name: "import.bin", extension: ".bin", source: "google-drive" }, 8 * 1024 * 1024, body.length, async (guard) => {
    const writer = createStorageWriteStream(`${importedId}.bin`);
    await pipeline(Readable.from([body]), guard, writer);
    return writer.bytesWritten;
  });
  assert.equal(imported.size, BigInt(body.length));
  const copiedId = new mongoose.Types.ObjectId(); keys.add(fileKey(copiedId, ".bin"));
  const copied = await copyFileWithQuota(`${importedId}.bin`, `${copiedId}.bin`, { _id: copiedId, userId, parentDirId: rootId, name: "copy.bin", extension: ".bin" }, 8 * 1024 * 1024);
  assert.equal(copied.size, imported.size);
  let received = 0;
  for await (const chunk of await readStoredFile(copied, null)) received += chunk.length;
  assert.equal(received, body.length);
  console.log("PASS: bounded multipart import writer, server-side copy, lazy archive reader");
  const empty = await start(actor, { name: "empty.txt", size: 0 });
  assert.equal((await putParts(empty, new Uint8Array())).ok, true);
  await completeUpload(actor, empty.sessionId);
  assert.equal((await File.findById(empty.sessionId))!.size, 0n);
  console.log("PASS: zero-byte file upload");
  {
    const multiActor = await User.findOneAndUpdate({ _id: userId }, { $set: { maxUploadSize: 32n * 1024n * 1024n, maxStorageInBytes: 64n * 1024n * 1024n } }, { returnDocument: "after" });
    const multiBytes = Buffer.alloc(11 * 1024 * 1024, 23);
    const multi = await start(multiActor, { name: "multipart.bin", size: multiBytes.length });
    assert.equal(multi.protocol, "multipart");
    assert.equal(multi.parts!.length, 2);
    await assert.rejects(() => completeUpload(wrongActor, multi.sessionId), /not found/);
    assert.equal((await putParts(multi, multiBytes)).ok, true);
    await completeUpload(multiActor, multi.sessionId);
    const multiFile = await File.findById(multi.sessionId);
    assert.equal(multiFile!.size, BigInt(multiBytes.length));
    assert.equal(multiFile!.storageProvider, "r2");
    const partial = await start(multiActor, { name: "partial.bin", size: multiBytes.length });
    assert.equal((await fetch(partial.parts![0].url, { method: "PUT", body: multiBytes.subarray(0, partial.partSize) })).ok, true);
    await assert.rejects(() => completeUpload(multiActor, partial.sessionId), /parts/);
    await abortUpload(multiActor, partial.sessionId);
    assert.equal((await getStorageSummary(multiActor!)).reservedInBytes, "0");
    console.log("PASS: multi-part upload, missing-part rejection and reservation release");
  }
} finally {
  for (const key of keys) await deleteObject(key);
  await File.deleteMany({ userId });
  await Directory.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
  await mongoose.connection.db!.collection("storage_reservations").deleteMany({ userId });
  await mongoose.connection.db!.collection("upload_sessions").deleteMany({ _id: { $in: ids } });
  await mongoose.connection.db!.collection("storage_write_intents").deleteMany({ $or: [{ _id: { $in: [...keys] } }, { key: { $in: [...keys] } }] } as any);
  await mongoose.connection.db!.collection("profile_cleanup").deleteMany({ $or: [{ _id: { $in: [...keys] } }, { key: { $in: [...keys] } }] } as any);
  await mongoose.connection.db!.collection("activities").deleteMany({ userId });
  await mongoose.disconnect();
}
