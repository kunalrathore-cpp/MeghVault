import { activeStorageProvider, recordProvider, storageClient, storageBucket, parseStoredProfile } from "./storageProvider.service.js";
import { DIRECT_PART_BYTES, createMultipart, signPart, inspectParts, finishMultipart, abortMultipart, createEmptyObject } from "./multipartStorage.service.js";
import mongoose from "mongoose";
import path from "node:path";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import File from "../models/file.model.js";
import User from "../models/user.model.js";
import { authorizeAccess } from "../utils/authorizeAccess.util.js";
import { getUserUploadLimit, UploadError } from "../utils/uploadLimit.util.js";
import { getStorageSummary, lockAccount } from "./storageQuota.service.js";
import { fileKey, inspectObject, copyObject, objectReadStream, deleteObject } from "./objectStorage.service.js";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { PROFILE_IMAGE_COOLDOWN_MS, PROFILE_IMAGE_MAX_BYTES, validateProfileImageDataUrl } from "../utils/profileImage.util.js";
import { z } from "zod";
import { safeFilenameSchema } from "../validators/common.validator.js";
import { logActivity } from "../utils/logActivity.util.js";

const inputSchema = z.object({ name: safeFilenameSchema, size: z.number().int().nonnegative().safe(), parentId: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(), targetUserId: z.string().regex(/^[a-f\d]{24}$/i).optional(), purpose: z.enum(["file", "profile"]).default("file"), contentType: z.string().max(100).default("application/octet-stream") }).strict();
const collection = () => mongoose.connection.db!.collection("upload_sessions");
const reservations = () => mongoose.connection.db!.collection("storage_reservations");
const oid = (id: unknown) => new mongoose.Types.ObjectId(String(id));
const EXPIRY_MS = 15 * 60_000;

export async function initiateUpload(actor: any, body: unknown) {
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) throw new UploadError(400, "Invalid upload metadata.");
  const input = parsed.data;
  const id = new mongoose.Types.ObjectId();
  const provider = activeStorageProvider();
  if (input.targetUserId && actor.role !== "Admin") throw new UploadError(403, "Administrator access required.");
  const target = input.targetUserId ? await User.findById(input.targetUserId).lean() : actor;
  if (!target) throw new UploadError(404, "Destination account not found.");
  const parentId = input.parentId ? oid(input.parentId) : target.rootDirId;
  const auth = await authorizeAccess({ user: actor, action: "write", resourceType: "directory", resourceId: parentId });
  if (!auth.allowed && input.purpose === "file") throw new UploadError(auth.status || 403, auth.message || "Upload access denied.");
  const ownerId = input.purpose === "profile" ? actor._id : auth.resource.userId;
  if (input.purpose === "profile" && input.size === 0) throw new UploadError(400, "Choose a nonempty profile image.");
  if (input.purpose === "profile" && !["image/png", "image/jpeg", "image/webp"].includes(input.contentType)) throw new UploadError(415, "Choose a PNG, JPEG, or WebP image.");
  const extension = input.purpose === "profile" ? ".webp" : path.extname(input.name);
  const expiresAt = new Date(Date.now() + EXPIRY_MS);
  const pendingKey = `${input.purpose === "profile" ? "profile" : "storage"}/_pending/${id}/${id}${extension}`;
  const finalKey = input.purpose === "profile" ? `profile/${id}.webp` : fileKey(id, extension);
  await mongoose.connection.transaction(async (session) => {
    const owner = await lockAccount(oid(ownerId), session);
    if (input.purpose === "profile") {
      if (owner.profileImageLastChangedAt && Date.now() - owner.profileImageLastChangedAt.getTime() < PROFILE_IMAGE_COOLDOWN_MS) throw new UploadError(429, "Wait 30 seconds between profile image changes.");
      if (input.size > PROFILE_IMAGE_MAX_BYTES) throw new UploadError(413, "Profile images must be 1 MB or smaller.");
    } else {
      if (input.size > Math.min(getUserUploadLimit(actor), getUserUploadLimit(owner as any))) throw new UploadError(413, "File exceeds your account upload limit.");
      const summary = await getStorageSummary(owner as any, session);
      if (BigInt(summary.availableForUploadInBytes) <= 0n || BigInt(input.size) > BigInt(summary.availableForUploadInBytes)) throw new UploadError(507, "There is not enough available storage.");
      await reservations().insertOne({ _id: id, userId: oid(ownerId), bytes: mongoose.mongo.Long.fromNumber(input.size), expiresAt }, { session });
    }
    // Serialize issuance with the account lock to bound outstanding permissions.
    const pending = await collection().countDocuments({ actorId: actor._id, storageProvider: provider, status: { $in: ["pending", "verifying"] }, expiresAt: { $gt: new Date() } }, { session });
    if (pending >= (input.purpose === "profile" ? 1 : 5)) throw new UploadError(429, "Finish or cancel your pending uploads first.");
    await collection().insertOne({ _id: id, actorId: actor._id, ownerId: oid(ownerId), parentId, name: input.name, expectedBytes: input.size, extension, purpose: input.purpose, contentType: input.contentType, storageProvider: provider, protocol: "multipart", pendingKey, finalKey, status: "pending", expiresAt, createdAt: new Date() }, { session });
  });
  try {
    if (input.size > 0) {
      const uploadId = await createMultipart(pendingKey, input.contentType, String(id), provider);
      const attached = await collection().updateOne({ _id: id, status: "pending" }, { $set: { uploadId } });
      if (!attached.matchedCount) { await abortMultipart(pendingKey, uploadId, provider); throw new UploadError(409, "Upload cancelled."); }
    } else {
      await createEmptyObject(pendingKey, input.contentType, String(id), provider);
    }
    return { sessionId: String(id), protocol: "multipart", partSize: DIRECT_PART_BYTES, parts: await uploadPartPermissions(actor, String(id)), expiresAt };
  } catch (error) { await abortUpload(actor, String(id)); throw error; }
}

function validId(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new UploadError(400, "Invalid upload session.");
  return oid(id);
}
export async function uploadPartPermissions(actor: any, id: string) {
  const upload = await collection().findOne({ _id: validId(id), actorId: actor._id, storageProvider: activeStorageProvider(), status: "pending", expiresAt: { $gt: new Date() } });
  if (!upload || upload.protocol !== "multipart") throw new UploadError(409, "Upload is expired, cancelled, or no longer accepting parts.");
  if (upload.expectedBytes === 0) return [];
  if (!upload.uploadId) throw new UploadError(409, "Upload is still being initialized.");
  const count = Math.ceil(upload.expectedBytes / DIRECT_PART_BYTES);
  if (count > 10_000) throw new UploadError(413, "File exceeds the supported upload limit.");
  const parts = [] as { number: number; size: number; url: string }[];
  for (let number = 1; number <= count; number++) {
    const size = Math.min(DIRECT_PART_BYTES, upload.expectedBytes - (number - 1) * DIRECT_PART_BYTES);
    parts.push({ number, size, url: await signPart(upload.pendingKey, upload.uploadId, number, size, recordProvider(upload.storageProvider)) });
  }
  return parts;
}

async function completeStaging(upload: any) {
  if (upload.protocol !== "multipart" || upload.expectedBytes === 0) return;
  const provider = recordProvider(upload.storageProvider);
  // A lost completion response may already have produced the immutable staging object.
  try {
    const head = await inspectObject(upload.pendingKey, provider);
    if (head.Metadata?.["write-id"] === String(upload._id) && head.ContentLength === upload.expectedBytes) return;
    throw new UploadError(409, "Unexpected object occupies the upload key.");
  } catch (error) { if (error.name !== "NotFound" && error.$metadata?.httpStatusCode !== 404) throw error; }
  const parts = await inspectParts(upload.pendingKey, upload.uploadId, provider);
  const count = Math.ceil(upload.expectedBytes / DIRECT_PART_BYTES);
  if (parts.length !== count || parts.some((part, index) => part.PartNumber !== index + 1 || !part.ETag ||
    part.Size !== Math.min(DIRECT_PART_BYTES, upload.expectedBytes - index * DIRECT_PART_BYTES))) {
    throw new UploadError(400, "Uploaded parts do not match the expected file size. Retry the upload.");
  }
  try { await finishMultipart(upload.pendingKey, upload.uploadId, parts, provider); }
  catch (error) {
    const head = await inspectObject(upload.pendingKey, provider).catch(() => null);
    if (!head || head.Metadata?.["write-id"] !== String(upload._id) || head.ContentLength !== upload.expectedBytes) throw error;
  }
}

export async function uploadStatus(actor: any, id: string) {
  const upload = await collection().findOne({ _id: validId(id), actorId: actor._id, storageProvider: activeStorageProvider() });
  if (!upload) throw new UploadError(404, "Upload session not found.");
  return { status: upload.status, fileId: upload.status === "ready" ? String(upload._id) : undefined, expiresAt: upload.expiresAt };
}
export async function completeUpload(actor: any, id: string) {
  const filter = { _id: validId(id), actorId: actor._id, storageProvider: activeStorageProvider(), protocol: "multipart" };
  const existing = await collection().findOne(filter);
  if (!existing) throw new UploadError(404, "Upload session not found.");
  if (existing.status === "ready") return completionResponse(existing);
  const token = randomUUID();
  const upload = await collection().findOneAndUpdate({ ...filter, expiresAt: { $gt: new Date() }, $or: [{ status: "pending" }, { status: "verifying", lockedUntil: { $lt: new Date() } }] }, { $set: { status: "verifying", token, lockedUntil: new Date(Date.now() + 5 * 60_000) } }, { returnDocument: "after" });
  if (!upload) throw new UploadError(409, "Upload is expired, cancelled, or already being verified.");
  try {
    const provider = recordProvider(upload.storageProvider);
    await completeStaging(upload);
    const head = await inspectObject(upload.pendingKey, provider);
    if (head.ContentLength !== upload.expectedBytes) throw new UploadError(400, "Uploaded size does not match the declared size.");
    if (upload.purpose === "profile") {
      const stream = await objectReadStream(upload.pendingKey, provider);
      const chunks: Buffer[] = []; let bytes = 0;
      for await (const chunk of stream) { bytes += chunk.length; if (bytes > PROFILE_IMAGE_MAX_BYTES) { stream.destroy(); throw new UploadError(413, "Profile image exceeds 1 MB."); } chunks.push(Buffer.from(chunk)); }
      const sourceImage = Buffer.concat(chunks);
      const validation = validateProfileImageDataUrl(`data:${upload.contentType};base64,${sourceImage.toString("base64")}`);
      if (validation.valid === false) throw new UploadError(validation.status, validation.error);
      const image = await sharp(sourceImage, { limitInputPixels: 16_000_000, animated: false }).rotate().resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer()
        .catch(() => { throw new UploadError(400, "The uploaded image could not be decoded. Choose a valid PNG, JPEG, or WebP image."); });
      await storageClient(provider).send(new PutObjectCommand({ Bucket: storageBucket(provider), Key: upload.finalKey, Body: image, ContentType: "image/webp", CacheControl: "private, max-age=60", Metadata: { "write-id": String(upload._id) }, IfNoneMatch: "*" })).catch(async (error) => {
        if (error.$metadata?.httpStatusCode !== 412) throw error;
        const prior = await inspectObject(upload.finalKey, provider);
        if (prior.Metadata?.["write-id"] !== String(upload._id)) throw error;
        return prior;
      });
    } else {
      await copyObject(upload.pendingKey, upload.finalKey, head.ETag, provider);
      const stored = await inspectObject(upload.finalKey, provider);
      if (stored.ContentLength !== upload.expectedBytes) throw new UploadError(400, "Stored file size verification failed.");
    }
    await mongoose.connection.transaction(async (session) => {
      const owner = await lockAccount(upload.ownerId, session);
      const claimed = await collection().findOne({ ...filter, status: "verifying", token }, { session });
      if (!claimed) throw new UploadError(409, "Upload session changed. Retry verification.");
      if (upload.purpose === "profile") {
        const cutoff = new Date(Date.now() - PROFILE_IMAGE_COOLDOWN_MS);
        const result = await User.updateOne({ _id: actor._id, $or: [{ profileImageLastChangedAt: { $exists: false } }, { profileImageLastChangedAt: null }, { profileImageLastChangedAt: { $lte: cutoff } }] }, { $set: { profile: `${provider}:${upload.finalKey}`, profileImageLastChangedAt: new Date() } }, { session, runValidators: true });
        if (!result.matchedCount) throw new UploadError(429, "Wait 30 seconds between profile image changes.");
        upload.previousProfile = owner.profile;
      } else {
        const auth = await authorizeAccess({ user: actor, action: "write", resourceType: "directory", resourceId: upload.parentId });
        if (!auth.allowed || String(auth.resource.userId) !== String(upload.ownerId) || auth.resource.isTrashed) throw new UploadError(403, "Upload destination is no longer available.");
        const summary = await getStorageSummary(owner as any, session);
        const reservation = await reservations().findOne({ _id: upload._id, expiresAt: { $gt: new Date() } }, { session });
        if (!reservation || BigInt(summary.usedInBytes) + BigInt(summary.reservedInBytes) > BigInt(summary.maximumInBytes) || upload.expectedBytes > Math.min(getUserUploadLimit(owner as any), getUserUploadLimit(actor))) throw new UploadError(507, "Storage reservation or upload limit is no longer valid.");
        await File.create([{ _id: upload._id, name: upload.name, extension: upload.extension, userId: upload.ownerId, parentDirId: upload.parentId, size: BigInt(upload.expectedBytes), storageKey: upload.finalKey, storageProvider: provider }], { session });
        await reservations().deleteOne({ _id: upload._id }, { session });
      }
      await collection().updateOne({ ...filter, token }, { $set: { status: "ready", previousProfile: upload.previousProfile, completedAt: new Date() }, $unset: { token: "", lockedUntil: "" } }, { session });
    });
    if (upload.purpose === "file") logActivity({ userId: actor._id, resourceType: "file", resourceId: upload._id, action: "upload", details: { name: upload.name, extension: upload.extension, size: upload.expectedBytes } });
    // Publication is complete. Remove staging immediately; the delayed sweep still
    // catches objects recreated by replaying a permission before it expires.
    await deleteObject(upload.pendingKey, { provider }).catch(() => { /* Durable sweep retries cleanup. */ });
    return completionResponse(upload);
  } catch (error) {
    await collection().updateOne({ ...filter, token }, { $set: { status: "pending" }, $unset: { token: "", lockedUntil: "" } });
    throw error;
  }
}
async function completionResponse(upload: any) {
  if (upload.purpose !== "profile") return { fileId: String(upload._id), status: "ready" };
  const user = await User.findById(upload.actorId).lean();
  return { user: { id: String(user!._id), name: user!.name, email: user!.email, role: user!.role, profile: `/api/user/profile-image/${String(upload._id)}`, profileImageLastChangedAt: user!.profileImageLastChangedAt } };
}
export async function abortUpload(actor: any, id: string) {
  const result = await collection().findOneAndUpdate({ _id: validId(id), actorId: actor._id, storageProvider: activeStorageProvider(), status: "pending" }, { $set: { status: "aborted" } }, { returnDocument: "after" });
  if (result) {
    // Cancel the provider upload before releasing its reservation. Failed aborts remain recoverable.
    if (result.uploadId) await abortMultipart(result.pendingKey, result.uploadId, recordProvider(result.storageProvider));
    await reservations().deleteOne({ _id: result._id });
  }
  return { message: "Upload cancellation recorded." };
}

/** Safe to run from multiple processes: cleanup is idempotent and never deletes a ready final object. */
export async function cleanExpiredUploads(options: { signal?: AbortSignal; removeObject?: (key: string) => Promise<void>; sessionIds?: mongoose.Types.ObjectId[] } = {}) {
  const { signal } = options;
  const remove = async (key: string, provider = activeStorageProvider()) => {
    if (options.removeObject) return options.removeObject(key);
    await deleteObject(key, { background: true, signal, provider });
  };
  const db = mongoose.connection.db!;
  if (!options.sessionIds) {
  const profiles = db.collection<{ _id: string; key?: string; provider?: "r2" }>("profile_cleanup");
  for await (const entry of profiles.find({ provider: "r2" }).limit(100)) {
    signal?.throwIfAborted();
    const provider = recordProvider(entry.provider);
    const key = entry.key || entry._id;
    if (!await User.exists({ profile: `${provider}:${key}` })) await remove(key, provider);
    await profiles.deleteOne({ _id: entry._id });
  }
  const intents = db.collection<{ _id: string; key?: string; provider?: "r2"; expiresAt: Date }>("storage_write_intents");
  for await (const intent of intents.find({ provider: "r2", expiresAt: { $lt: new Date() } }).limit(100)) {
    signal?.throwIfAborted();
    const provider = recordProvider(intent.provider);
    const key = intent.key || intent._id;
    if (!await File.exists({ storageKey: key, storageProvider: provider })) await remove(key, provider);
    await intents.deleteOne({ _id: intent._id, expiresAt: intent.expiresAt });
  }
  }
  for await (const upload of collection().find({ storageProvider: "r2", ...(options.sessionIds ? { _id: { $in: options.sessionIds } } : {}), expiresAt: { $lt: new Date(Date.now() - 5 * 60_000) }, cleanedAt: { $exists: false } }).limit(100)) {
    signal?.throwIfAborted();
    if (upload.status === "verifying" && upload.lockedUntil > new Date()) continue;
    const claimed = await collection().findOneAndUpdate({ _id: upload._id, status: upload.status, $or: [{ status: { $ne: "verifying" } }, { lockedUntil: { $lte: new Date() } }] }, { $set: { status: upload.status === "ready" ? "ready" : "expired" } }, { returnDocument: "after" });
    if (!claimed) continue;
    const provider = recordProvider(upload.storageProvider);
    if (upload.uploadId) await abortMultipart(upload.pendingKey, upload.uploadId, provider, signal);
    await remove(upload.pendingKey, provider);
    if (upload.status !== "ready") await remove(upload.finalKey, provider);
    const previous = parseStoredProfile(upload.previousProfile);
    if (previous && !await User.exists({ profile: upload.previousProfile })) await remove(previous.key, previous.provider);
    await reservations().deleteOne({ _id: upload._id });
    await collection().updateOne({ _id: upload._id }, { $set: { status: upload.status === "ready" ? "ready" : "expired", cleanedAt: new Date() } });
  }
}
