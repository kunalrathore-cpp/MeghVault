import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, ListPartsCommand, UploadPartCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { storageClient, storageBucket, type StorageProvider } from "./storageProvider.service.js";

export const DIRECT_PART_BYTES = 10 * 1024 * 1024;

export async function createMultipart(key: string, contentType: string, writeId: string, provider: StorageProvider) {
  const result = await storageClient(provider).send(new CreateMultipartUploadCommand({ Bucket: storageBucket(provider), Key: key,
    ContentType: contentType, Metadata: { "write-id": writeId } }));
  if (!result.UploadId) throw new Error("Storage did not issue an upload ID.");
  return result.UploadId;
}

export async function signPart(key: string, uploadId: string, number: number, size: number, provider: StorageProvider) {
  const url = await getSignedUrl(storageClient(provider), new UploadPartCommand({ Bucket: storageBucket(provider), Key: key,
    UploadId: uploadId, PartNumber: number, ContentLength: size }), { expiresIn: 300, signableHeaders: new Set(["content-length"]) });
  if (!new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";").includes("content-length")) {
    throw new Error("Upload permission must bind Content-Length.");
  }
  return url;
}

export async function inspectParts(key: string, uploadId: string, provider: StorageProvider) {
  const result = [] as { PartNumber?: number; Size?: number; ETag?: string }[];
  let marker: string | undefined;
  do {
    const page = await storageClient(provider).send(new ListPartsCommand({ Bucket: storageBucket(provider), Key: key, UploadId: uploadId, PartNumberMarker: marker }));
    result.push(...page.Parts ?? []);
    marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
  } while (marker);
  return result;
}

export async function finishMultipart(key: string, uploadId: string, parts: { PartNumber?: number; ETag?: string }[], provider: StorageProvider) {
  return storageClient(provider).send(new CompleteMultipartUploadCommand({ Bucket: storageBucket(provider), Key: key, UploadId: uploadId,
    MultipartUpload: { Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })) }, IfNoneMatch: "*" }));
}

export async function abortMultipart(key: string, uploadId: string, provider: StorageProvider, signal?: AbortSignal) {
  try { await storageClient(provider, true).send(new AbortMultipartUploadCommand({ Bucket: storageBucket(provider), Key: key, UploadId: uploadId }), { abortSignal: signal }); }
  catch (error) { if (error.name !== "NoSuchUpload" && error.$metadata?.httpStatusCode !== 404) throw error; }
}

export async function createEmptyObject(key: string, contentType: string, writeId: string, provider: StorageProvider) {
  return storageClient(provider).send(new PutObjectCommand({ Bucket: storageBucket(provider), Key: key, Body: Buffer.alloc(0),
    ContentLength: 0, ContentType: contentType, Metadata: { "write-id": writeId }, IfNoneMatch: "*" }));
}
