import { timingSafeEqual } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { fileContentType, requiresAttachment } from "../utils/fileContentType.util.js";
import { parseByteRange, permitsRange } from "../utils/httpRange.util.js";
import { storageBucket, storageClient, recordProvider } from "./storageProvider.service.js";
import { positiveIntegerSetting } from "../config/abuseProtection.js";

const streamProcessCap = positiveIntegerSetting("MEDIA_STREAM_MAX_PER_PROCESS", 32);
const streamUserCap = positiveIntegerSetting("MEDIA_STREAM_MAX_PER_USER", 8);
let streamCount = 0;
const userStreams = new Map<string, number>();

export function mediaHeaders(filename: string, download: boolean) {
  const type = fileContentType(filename);
  const name = encodeURIComponent(filename).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return { contentType: type, disposition: `${download || requiresAttachment(type) ? "attachment" : "inline"}; filename*=UTF-8''${name}` };
}

/** Disk records use the same active-document policy as R2, including the actual disk extension. */
export function diskMediaHeaders(filePath: string, filename: string, download = false) {
  const contentType = fileContentType(filePath);
  const metadata = mediaHeaders(filename, download || requiresAttachment(contentType));
  return {
    "Content-Type": contentType,
    "Content-Disposition": metadata.disposition,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
}

/** Browser-visible URLs contain identifiers, never R2 credentials or signatures. */
export function authenticatedMediaUrl(originalUrl: string, filename?: string): string {
  const url = new URL(originalUrl, "http://internal.invalid");
  url.searchParams.delete("accessUrl");
  const fileRoute = /^\/api\/file\/(?:stream\/)?([a-f\d]{24})(?:\/[^/]*)?$/i.exec(url.pathname);
  if (fileRoute && filename && filename !== "." && filename !== "..") {
    // The name is cosmetic and comes from authorized DB metadata. Resource
    // lookup and permissions continue to use the immutable ID, even after rename.
    url.pathname = `/api/file/${fileRoute[1]}/${encodeURIComponent(filename)}`;
  }
  return url.pathname + url.search;
}

export function validGatewaySecret(value: unknown): boolean {
  const secret = process.env.MEDIA_GATEWAY_SECRET;
  if (!secret || secret.length < 32 || typeof value !== "string" || value.length > 1024) return false;
  const expected = Buffer.from(secret), actual = Buffer.from(value);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Call only after the controller has authorized the current session/share. */
export async function deliverMedia(req: any, res: any, file: { storageKey: string; storageProvider?: unknown; name: string }, download = false) {
  const provider = recordProvider(file.storageProvider);
  const metadata = mediaHeaders(file.name, download);
  res.set({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  res.vary("Cookie"); res.vary("Origin");
  // PDF frames may be hosted by the configured frontend on another origin;
  // CSP frame-ancestors still restricts embedding to the trusted frontend.
  res.removeHeader("X-Frame-Options");
  if (req.headers["x-meghvault-media-gateway"] !== undefined) {
    if (!validGatewaySecret(req.headers["x-meghvault-media-gateway"])) return res.status(403).end();
    // This response is consumed only by the edge Worker, never forwarded to browsers.
    res.set("X-MeghVault-Media", "authorized");
    return res.json({ key: file.storageKey, ...metadata });
  }
  if (req.query.accessUrl === "true") return res.json({ url: authenticatedMediaUrl(req.originalUrl, file.name), expiresIn: null });

  // Bound fallback byte streams independently of cheap metadata/authorization.
  // Shared edge admission remains at the authenticated API and its rate limits.
  const principal = String(req.foundUser?._id || req.ip || "anonymous");
  const userCount = userStreams.get(principal) || 0;
  if (streamCount >= streamProcessCap || userCount >= streamUserCap) return res.set("Retry-After", "5").status(503).end();
  streamCount++; userStreams.set(principal, userCount + 1);

  const controller = new AbortController();
  const close = () => { if (!res.writableFinished) controller.abort(); };
  res.once("close", close);
  try {
    const client = storageClient(provider);
    const target = { Bucket: storageBucket(provider), Key: file.storageKey };
    const head = await client.send(new HeadObjectCommand(target), { abortSignal: controller.signal });
    const size = head.ContentLength!;
    let range;
    try { range = parseByteRange(permitsRange(req.headers["if-range"], head.ETag || "", head.LastModified || new Date(0)) ? req.headers.range : null, size); }
    catch { return res.set("Content-Range", `bytes */${size}`).status(416).end(); }
    const length = range ? range.length : size;
    res.set({ "Content-Type": metadata.contentType, "Content-Disposition": metadata.disposition, "Accept-Ranges": "bytes", "Content-Length": String(length) });
    if (head.ETag) res.set("ETag", head.ETag);
    if (head.LastModified) res.set("Last-Modified", head.LastModified.toUTCString());
    if (range) res.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${size}`);
    res.status(range ? 206 : 200);
    if (req.method === "HEAD" || length === 0) return res.end();
    const object = await client.send(new GetObjectCommand({ ...target, IfMatch: head.ETag,
      ...(range ? { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` } : {}) }), { abortSignal: controller.signal });
    await pipeline(object.Body as Readable, res, { signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) return;
    if (res.headersSent) { res.destroy(); return; }
    res.removeHeader("Content-Length"); res.removeHeader("Content-Range");
    const status = (error as any).$metadata?.httpStatusCode;
    return res.status(status === 404 ? 404 : 503).end();
  } finally {
    res.off("close", close);
    streamCount--;
    const remaining = (userStreams.get(principal) || 1) - 1;
    if (remaining) userStreams.set(principal, remaining); else userStreams.delete(principal);
  }
}
