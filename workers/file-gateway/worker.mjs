import { parseByteRange, permitsRange } from "../../server/utils/httpRange.util.ts";

const id = "[a-fA-F0-9]{24}";
const filePath = new RegExp(`^/api/file/(?:${id}(?:/[^/]+)?|stream/${id}/[^/]+)$`);
const profilePath = new RegExp(`^/api/user/profile-image/${id}$`);
const sharePath = new RegExp(`^/api/share/public/[A-Za-z0-9]{1,12}/stream(?:/${id})?$`);
const headerNames = ["access-control-allow-origin", "access-control-allow-credentials", "content-security-policy", "cross-origin-resource-policy", "strict-transport-security", "set-cookie"];

function privateHeaders() {
  return new Headers({ "Cache-Control": "private, no-store", "Vary": "Origin, Cookie", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
}
function failure(status) {
  return new Response(status === 401 ? "Sign in to MeghVault to access this file." : "File access denied or temporarily unavailable.", { status, headers: privateHeaders() });
}

async function fetchOrigin(request, originFetch) {
  // Workers runtimes before fetch_redirect_error support follow/manual only.
  // Never follow an origin redirect carrying session or gateway credentials.
  const response = await originFetch(request, { redirect: "manual" });
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    await response.body?.cancel();
    throw new TypeError("Origin redirects are not allowed.");
  }
  return response;
}

/** Same-host route: the API's host-only session cookie reaches this Worker. */
export async function handleMedia(request, env, originFetch = fetch) {
  const url = new URL(request.url);
  const clean = new Headers(request.headers);
  // Never accept an internal authorization header from a browser.
  clean.delete("x-meghvault-media-gateway");
  // Same-zone subrequests derive CF-Connecting-IP from x-real-ip. Use only
  // the visitor address supplied by Cloudflare, never a client forwarding header.
  const visitorIp = request.headers.get("cf-connecting-ip");
  clean.delete("x-real-ip");
  if (visitorIp) clean.set("x-real-ip", visitorIp);
  const passthrough = () => fetchOrigin(new Request(request, { headers: clean, redirect: "manual" }), originFetch).catch(() => failure(503));
  const isShare = sharePath.test(url.pathname);
  const supported = isShare || profilePath.test(url.pathname) || (filePath.test(url.pathname) && !url.pathname.endsWith("/thumbnail"));
  if (!supported || !["GET", "HEAD"].includes(request.method) || url.searchParams.get("accessUrl") === "true") return passthrough();
  if (!isShare && !request.headers.get("cookie")) return failure(401);
  if (!env.MEDIA_GATEWAY_SECRET || env.MEDIA_GATEWAY_SECRET.length < 32 || !env.PRIVATE_FILES) return failure(503);
  try {
    // Fetching the same route hostname from a routed Worker reaches its origin.
    // GET metadata even for a browser HEAD; authorize every request afresh.
    const authHeaders = new Headers({ "x-meghvault-media-gateway": env.MEDIA_GATEWAY_SECRET, "accept": "application/json" });
    if (visitorIp) authHeaders.set("x-real-ip", visitorIp);
    for (const name of ["cookie", "origin", "x-share-ticket"]) if (clean.has(name)) authHeaders.set(name, clean.get(name));
    const authorization = await fetchOrigin(new Request(url, { method: "GET", headers: authHeaders, redirect: "manual", signal: AbortSignal.timeout(10_000) }), originFetch);
    if (!authorization.ok) {
      await authorization.body?.cancel();
      const denied = failure([401,403,404,410,429].includes(authorization.status) ? authorization.status : 503);
      for (const name of headerNames) if (authorization.headers.has(name)) denied.headers.set(name, authorization.headers.get(name));
      const retry = authorization.headers.get("retry-after");
      if (retry && /^\d{1,8}$/.test(retry)) denied.headers.set("retry-after", retry);
      return denied;
    }
    if (authorization.headers.get("X-MeghVault-Media") !== "authorized") { await authorization.body?.cancel(); return failure(503); }
    const metadata = await authorization.json();
    if (typeof metadata.key !== "string" || !/^(storage|profile)\//.test(metadata.key) || metadata.key.length > 1024 || typeof metadata.contentType !== "string" || typeof metadata.disposition !== "string") return failure(503);
    const headers = privateHeaders();
    for (const name of headerNames) if (authorization.headers.has(name)) headers.set(name, authorization.headers.get(name));
    const object = await env.PRIVATE_FILES.head(metadata.key);
    if (!object) return failure(404);
    let range;
    try { range = parseByteRange(permitsRange(request.headers.get("if-range"), object.httpEtag, object.uploaded) ? request.headers.get("range") : null, object.size); }
    catch { headers.set("Content-Range", `bytes */${object.size}`); return new Response(null, { status: 416, headers }); }
    headers.set("Content-Type", metadata.contentType);
    headers.set("Content-Disposition", metadata.disposition);
    headers.set("Accept-Ranges", "bytes");
    headers.set("ETag", object.httpEtag);
    headers.set("Last-Modified", object.uploaded.toUTCString());
    headers.set("Content-Length", String(range ? range.length : object.size));
    if (range) headers.set("Content-Range", `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
    const status = range ? 206 : 200;
    if (request.method === "HEAD" || object.size === 0) return new Response(null, { status, headers });
    const result = await env.PRIVATE_FILES.get(metadata.key, { onlyIf: { etagMatches: object.etag }, ...(range ? { range } : {}) });
    if (!result || !("body" in result)) return failure(result ? 412 : 404);
    return new Response(result.body, { status, headers });
  } catch { return failure(503); }
}

export default { fetch: (request, env) => handleMedia(request, env) };
