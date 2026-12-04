import { z } from "zod";

const CACHE_MS = 5 * 60_000;
const RETRY_MS = 60_000;
const STALE_MS = 24 * 60 * 60_000;
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const sampleSchema = z.object({ max: z.object({ payloadSize: integer, metadataSize: integer, objectCount: integer, uploadCount: integer }), dimensions: z.object({ datetime: z.string().datetime({ offset: true }) }) });
export type R2StorageMetrics = { payloadInBytes: string; metadataInBytes: string; totalInBytes: string; objectCount: number; pendingUploads: number; reportedAt: string; fetchedAt: string; stale: boolean };
export class CloudflareAnalyticsError extends Error {
  readonly status = 503;
  constructor() { super("Cloudflare storage analytics are currently unavailable. Please try again shortly."); }
}

/** Bounded process cache, coalesced requests and failure cooldown protect provider quotas. */
export function createR2MetricsReader(request: typeof fetch = fetch, clock = Date.now) {
  let cache: R2StorageMetrics | undefined;
  let scope = "";
  let nextAttempt = 0;
  let inFlight: Promise<R2StorageMetrics> | undefined;
  return async function read(): Promise<R2StorageMetrics> {
    const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const bucket = process.env.R2_BUCKET_NAME?.trim();
    const token = process.env.CLOUDFLARE_ANALYTICS_API_TOKEN?.trim();
    if (!account || !/^[a-f0-9]{32}$/i.test(account) || !bucket || !token) throw new CloudflareAnalyticsError();
    const identity = `${account}:${bucket}`;
    if (scope !== identity) { scope = identity; cache = undefined; nextAttempt = 0; inFlight = undefined; }
    const usableCache = () => cache && clock() - Date.parse(cache.fetchedAt) <= STALE_MS;
    if (clock() < nextAttempt) {
      if (usableCache()) return { ...cache!, stale: cache!.stale || clock() - Date.parse(cache!.fetchedAt) >= CACHE_MS };
      throw new CloudflareAnalyticsError();
    }
    if (inFlight) return inFlight;
    const query = `query R2Storage($account: string!, $bucket: string!, $start: Time!, $end: Time!) {
      viewer { accounts(filter: {accountTag: $account}) {
        r2StorageAdaptiveGroups(limit: 1, filter: {bucketName: $bucket, datetime_geq: $start, datetime_leq: $end}, orderBy: [datetime_DESC]) {
          max { payloadSize metadataSize objectCount uploadCount } dimensions { datetime }
        }
      } }
    }`;
    inFlight = (async () => {
      try {
        const now = clock();
        const response = await request("https://api.cloudflare.com/client/v4/graphql", {
          method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ query, variables: { account, bucket, start: new Date(now - 3 * 86400000).toISOString(), end: new Date(now).toISOString() } }), signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error("Provider unavailable");
        const payload = await response.json();
        if (payload.errors?.length) throw new Error("Provider rejected analytics query");
        const sample = sampleSchema.parse(payload.data?.viewer?.accounts?.[0]?.r2StorageAdaptiveGroups?.[0]);
        // Latest observation, not a sum of repeated storage snapshots.
        const metrics: R2StorageMetrics = { payloadInBytes: String(sample.max.payloadSize), metadataInBytes: String(sample.max.metadataSize), totalInBytes: (BigInt(sample.max.payloadSize) + BigInt(sample.max.metadataSize)).toString(), objectCount: sample.max.objectCount, pendingUploads: sample.max.uploadCount, reportedAt: sample.dimensions.datetime, fetchedAt: new Date(clock()).toISOString(), stale: false };
        if (scope === identity) { cache = metrics; nextAttempt = clock() + CACHE_MS; }
        return metrics;
      } catch {
        if (scope === identity) nextAttempt = clock() + RETRY_MS;
        if (scope === identity && usableCache()) { cache = { ...cache!, stale: true }; return cache; }
        throw new CloudflareAnalyticsError();
      } finally { if (scope === identity) inFlight = undefined; }
    })();
    return inFlight;
  };
}
export const getR2StorageMetrics = createR2MetricsReader();
