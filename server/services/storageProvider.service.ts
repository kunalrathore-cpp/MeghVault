import { S3Client } from "@aws-sdk/client-s3";
import { Agent } from "node:https";

export type StorageProvider = "r2";
const clients = new Map<string, S3Client>();

export function activeStorageProvider(): StorageProvider {
  const value = process.env.STORAGE_PROVIDER || "r2";
  if (value !== "r2") throw new Error("STORAGE_PROVIDER must be r2.");
  return value;
}

/** Never reinterpret a record belonging to a retired provider as an R2 object. */
export function recordProvider(value?: unknown): StorageProvider {
  if (value !== "r2") throw new Error("Object is not assigned to the active R2 storage provider.");
  return value;
}

export function storageBucket(provider = activeStorageProvider()) {
  recordProvider(provider);
  const value = process.env.R2_BUCKET_NAME;
  if (!value) throw new Error(`${provider.toUpperCase()} bucket is not configured.`);
  return value;
}

export function storageClient(provider = activeStorageProvider(), background = false, meteredImport = false) {
  const cacheKey = `${provider}:${background}:${meteredImport}`;
  let client = clients.get(cacheKey);
  if (client) return client;
  storageBucket(provider);
  if (!process.env.R2_ENDPOINT || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
    throw new Error("R2 endpoint and credentials are required.");
  }
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  client = new S3Client({
    region: "auto",
    endpoint: process.env.R2_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: background || meteredImport ? 1 : 3,
    requestHandler: { connectionTimeout: background ? 3_000 : 10_000, socketTimeout: background ? 5_000 : 120_000,
      httpsAgent: new Agent({ keepAlive: true, maxSockets: background ? 2 : 16 }) },
  });
  clients.set(cacheKey, client);
  return client;
}

export function parseStoredProfile(value: unknown): { key: string; provider: StorageProvider } | null {
  if (typeof value !== "string") return null;
  const match = /^r2:(profile\/[a-f\d]{24}\.webp)$/i.exec(value);
  return match ? { provider: "r2", key: match[1] } : null;
}
