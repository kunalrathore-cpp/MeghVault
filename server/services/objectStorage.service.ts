import { HeadObjectCommand, GetObjectCommand, CopyObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";
import { PassThrough, Writable, Readable } from "node:stream";
import { createReadStream, createWriteStream } from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { activeStorageProvider, recordProvider, storageClient, storageBucket, type StorageProvider } from "./storageProvider.service.js";
import { fileContentType, requiresAttachment } from "../utils/fileContentType.util.js";
import { createImportByteMeter } from "./importBandwidth.service.js";

export const objectStorageEnabled = () => { activeStorageProvider(); return Boolean(process.env.R2_BUCKET_NAME); };
export const fileKey = (id: unknown, extension = "") => `storage/${id}${extension && !extension.startsWith(".") ? "." : ""}${extension}`;
export async function inspectObject(key: string, provider = activeStorageProvider()) {
  return storageClient(provider).send(new HeadObjectCommand({ Bucket: storageBucket(provider), Key: key }));
}
export async function objectReadStream(key: string, provider = activeStorageProvider()) {
  const result = await storageClient(provider).send(new GetObjectCommand({ Bucket: storageBucket(provider), Key: key }));
  return result.Body as Readable;
}
export async function objectUrl(key: string, filename?: string, download = false, provider = activeStorageProvider()) {
  const type = fileContentType(key);
  return getSignedUrl(storageClient(provider), new GetObjectCommand({ Bucket: storageBucket(provider), Key: key,
    ResponseContentType: type,
    ResponseContentDisposition: `${download || requiresAttachment(type) ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(filename || "file")}`,
    ResponseCacheControl: "private, max-age=60",
  }), { expiresIn: 120 });
}
export async function copyObject(source: string, destination: string, etag?: string, provider = activeStorageProvider()) {
  await storageClient(provider).send(new CopyObjectCommand({ Bucket: storageBucket(provider), Key: destination,
    CopySource: `${storageBucket(provider)}/${source.split("/").map(encodeURIComponent).join("/")}`,
    CopySourceIfMatch: etag, MetadataDirective: "REPLACE", ContentType: fileContentType(destination),
  }));
}

/** Permanently remove the exact R2 key, never a broad ID-prefix match. */
export async function deleteObject(key: string, options: { background?: boolean; signal?: AbortSignal; provider?: StorageProvider } = {}) {
  const signal = options.background
    ? AbortSignal.any([AbortSignal.timeout(10_000), ...(options.signal ? [options.signal] : [])])
    : options.signal;
  const provider = options.provider || activeStorageProvider();
  const storage = storageClient(provider, options.background);
  await storage.send(new DeleteObjectCommand({ Bucket: storageBucket(provider), Key: key }), { abortSignal: signal });
}

/** Multipart buffers are bounded to two 5 MiB parts, independently of file size. */
class ObjectWriter extends Writable {
  private meter = createImportByteMeter();
  private pendingWrite: Promise<void> = Promise.resolve();
  bytesWritten = 0;
  private body = new PassThrough({ highWaterMark: 64 * 1024 });
  private upload?: Upload;
  private done: Promise<unknown> = Promise.resolve();
  private heartbeat?: ReturnType<typeof setInterval>;
  constructor(private key: string, private provider = activeStorageProvider()) {
    super({ highWaterMark: 64 * 1024, autoDestroy: true });
  }
  override _construct(callback: (error?: Error | null) => void) {
    const intents = mongoose.connection.db!.collection<{ _id: string; expiresAt: Date }>("storage_write_intents");
    intents.updateOne({ _id: `${this.provider}:${this.key}` }, { $set: { key: this.key, provider: this.provider, expiresAt: new Date(Date.now() + 60 * 60_000) } }, { upsert: true }).then(() => {
      this.heartbeat = setInterval(() => {
        intents.updateOne({ _id: `${this.provider}:${this.key}` }, { $set: { expiresAt: new Date(Date.now() + 60 * 60_000) } }).catch((error) => this.destroy(error));
      }, 60_000);
      this.heartbeat.unref();
      this.startUpload(); callback();
    }, callback);
  }
  private startUpload() {
    // Metered payloads must not be retried invisibly by the SDK.
    this.upload = new Upload({ client: storageClient(this.provider, false, Boolean(this.meter)), params: { Bucket: storageBucket(this.provider), Key: this.key, Body: this.body, ContentType: fileContentType(this.key) }, queueSize: 2, partSize: 5 * 1024 * 1024, leavePartsOnError: false });
    this.done = this.upload.done();
    this.done.catch((error) => this.destroy(error));
  }
  override _write(chunk: Buffer, _encoding: BufferEncoding, callback: (error?: Error | null) => void) {
    this.pendingWrite = (async () => {
      for (let offset = 0; offset < chunk.length; offset += 64 * 1024) {
        if (this.destroyed) throw new Error("Import upload was cancelled.");
        const part = chunk.subarray(offset, offset + 64 * 1024);
        await this.meter?.consume(part.length);
        this.bytesWritten += part.length;
        await new Promise<void>((resolve, reject) => this.body.write(part, (error) => error ? reject(error) : resolve()));
      }
    })();
    this.pendingWrite.then(() => callback(), callback);
  }
  override _final(callback: (error?: Error | null) => void) {
    this.body.end();
    this.done.then(() => callback(), callback);
  }
  override _destroy(error: Error | null, callback: (error?: Error | null) => void) {
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.body.destroy();
    if (error) this.upload?.abort().catch(() => {});
    this.pendingWrite.catch(() => {}).then(() => this.meter?.close()).then(() => callback(error), (settlementError) => callback(error || settlementError));
  }
}
export function createStorageWriteStream(destination: string, options?: Parameters<typeof createWriteStream>[1]) {
  return objectStorageEnabled() ? new ObjectWriter(`storage/${path.basename(destination)}`) : createWriteStream(destination, options);
}
export async function readStoredFile(file: { storageKey?: string; storageProvider?: StorageProvider; _id: unknown; extension?: string }, localPath: string | null) {
  if (file.storageKey) return Readable.from((async function* () {
    const stream = await objectReadStream(file.storageKey!, recordProvider(file.storageProvider));
    try { yield* stream; } finally { stream.destroy(); }
  })());
  if (!localPath) throw new Error("File missing from storage.");
  return createReadStream(localPath);
}
