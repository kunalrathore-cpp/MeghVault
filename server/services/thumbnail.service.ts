import sharp from "sharp";
import mongoose from "mongoose";
import { createHash, randomUUID } from "node:crypto";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { recordProvider, storageBucket, storageClient } from "./storageProvider.service.js";
import { deleteObject } from "./objectStorage.service.js";

export const THUMBNAIL_MAX_SOURCE_BYTES = 16 * 1024 * 1024;
const supported = /\.(png|jpe?g|gif|webp)$/i;
type Thumbnail = { _id: mongoose.Types.ObjectId; state: "working" | "ready" | "skipped"; leaseUntil: Date; checkAt: Date; key?: string; etag?: string };
const records = () => mongoose.connection.db!.collection<Thumbnail>("file_thumbnails");
export const thumbnailKey = (id: unknown) => `thumbnails/v1/${id}.webp`;
let active = 0;

/** Decode only bounded raster inputs; output is a single frame with metadata stripped. */
export async function encodeThumbnail(input: Buffer) {
  if (input.length > THUMBNAIL_MAX_SOURCE_BYTES) throw new Error("Thumbnail source too large");
  const image = sharp(input, { limitInputPixels: 24_000_000, animated: false, failOn: "warning" });
  const metadata = await image.metadata();
  if (!["png", "jpeg", "gif", "webp"].includes(metadata.format || "")) throw new Error("Unsupported image");
  return image.rotate().resize({ width: 480, height: 360, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 72, effort: 3 }).timeout({ seconds: 5 }).toBuffer();
}

/** Persisted per-file lease prevents duplicate work across API instances. */
export async function getThumbnail(file: any, ifNoneMatch?: string): Promise<{ etag: string; body?: Buffer; unchanged?: boolean } | null> {
  if (!file.storageKey || !supported.test(file.name) || BigInt(file.size || 0) > BigInt(THUMBNAIL_MAX_SOURCE_BYTES)) return null;
  const provider = recordProvider(file.storageProvider);
  const saved = await records().findOne({ _id: file._id });
  if (saved?.state === "ready" && saved.etag) {
    if (ifNoneMatch?.split(",").some(value => value.trim().replace(/^W\//, "") === saved.etag || value.trim() === "*")) return { etag: saved.etag, unchanged: true };
    try {
      const result = await storageClient(provider).send(new GetObjectCommand({ Bucket: storageBucket(provider), Key: saved.key }), { abortSignal: AbortSignal.timeout(15_000) });
      return { etag: saved.etag, body: Buffer.from(await result.Body!.transformToByteArray()) };
    } catch (error) {
      // Rebuild disposable derivatives on the next request if storage lost one.
      // Provider outages retain the descriptor and never refetch the original.
      if ((error as any).$metadata?.httpStatusCode === 404) await records().updateOne({ _id: file._id, etag: saved.etag }, { $set: { state: "skipped", leaseUntil: new Date(0) } });
      return null;
    }
  }
  if (saved && saved.leaseUntil > new Date()) return null;
  if (active >= 2) return null;
  active++;
  try {
    try { await records().insertOne({ _id: file._id, state: "working", leaseUntil: new Date(0), checkAt: new Date() }); }
    catch (error) { if ((error as any).code !== 11000) throw error; }
    const leaseUntil = new Date(Date.now() + 5 * 60_000);
    const claim = await records().updateOne({ _id: file._id, state: { $ne: "ready" }, leaseUntil: { $lte: new Date() } }, { $set: { state: "working", leaseUntil, checkAt: leaseUntil } });
    if (!claim.modifiedCount) return null;
    let source: any;
    let sourceDeadline: ReturnType<typeof setTimeout> | undefined;
    try {
      source = await storageClient(provider).send(new GetObjectCommand({ Bucket: storageBucket(provider), Key: file.storageKey }), { abortSignal: AbortSignal.timeout(20_000) });
      sourceDeadline = setTimeout(() => source.Body?.destroy?.(new Error("Thumbnail read timed out")), 20_000);
      sourceDeadline.unref();
      const chunks: Buffer[] = []; let bytes = 0;
      for await (const chunk of source.Body) {
        bytes += chunk.length;
        if (bytes > THUMBNAIL_MAX_SOURCE_BYTES) throw new Error("Thumbnail source too large");
        chunks.push(Buffer.from(chunk));
      }
      const body = await encodeThumbnail(Buffer.concat(chunks));
      const key = thumbnailKey(file._id);
      await storageClient(provider).send(new PutObjectCommand({ Bucket: storageBucket(provider), Key: key, Body: body, ContentType: "image/webp", CacheControl: "private, max-age=60", Metadata: { "generation": randomUUID() } }), { abortSignal: AbortSignal.timeout(20_000) });
      const etag = '"' + createHash("sha256").update(body).digest("hex") + '"';
      await records().updateOne({ _id: file._id, leaseUntil }, { $set: { state: "ready", key, etag, checkAt: new Date(Date.now() + 86400_000) } });
      return { etag, body };
    } catch {
      // Bad images and provider outages cannot trigger repeated decoding on refresh.
      await records().updateOne({ _id: file._id, leaseUntil }, { $set: { state: "skipped", leaseUntil: new Date(Date.now() + 10 * 60_000) } });
      return null;
    } finally { clearTimeout(sourceDeadline); source?.Body?.destroy?.(); }
  } finally { active--; }
}

/** Durable records also cover account deletion and generation/deletion races. */
export async function cleanOrphanThumbnails(signal?: AbortSignal) {
  for await (const record of records().find({ checkAt: { $lte: new Date() }, leaseUntil: { $lte: new Date() } }).limit(50)) {
    signal?.throwIfAborted();
    if (!await mongoose.connection.db!.collection("files").findOne({ _id: record._id }, { projection: { _id: 1 } })) {
      await deleteObject(thumbnailKey(record._id), { background: true, signal });
      await records().deleteOne({ _id: record._id, leaseUntil: record.leaseUntil });
    } else await records().updateOne({ _id: record._id }, { $set: { checkAt: new Date(Date.now() + 86400_000) } });
  }
}
