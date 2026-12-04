import assert from "node:assert/strict";
import { test } from "node:test";
import { Readable } from "node:stream";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import mongoose from "mongoose";
import { createHttpApp } from "../../../httpApp.js";
import File from "../../../models/file.model.js";
import Session from "../../../models/session.model.js";
import User from "../../../models/user.model.js";
import Share from "../../../models/share.model.js";
import Activity from "../../../models/activity.model.js";
import { parseByteRange, permitsRange } from "../../../utils/httpRange.util.js";
import { authenticatedMediaUrl, mediaHeaders, diskMediaHeaders } from "../../../services/mediaDelivery.service.js";
import { storageClient } from "../../../services/storageProvider.service.js";
// Same executable module that Wrangler deploys; importing it never opens R2.
import { handleMedia } from "../../../../workers/file-gateway/worker.mjs";

test("disk previews force active documents to download and retain passive previews", () => {
  for (const extension of ["html", "htm", "svg", "xml", "xhtml"]) {
    const headers = diskMediaHeaders(`/storage/fixture.${extension}`, "photo.png");
    assert.match(headers["Content-Disposition"], /^attachment/);
    assert.equal(headers["Cache-Control"], "private, no-store");
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
  }
  assert.match(diskMediaHeaders("/storage/file.png", "active.html")["Content-Disposition"], /^attachment/);
  for (const extension of ["png", "pdf"]) {
    assert.match(diskMediaHeaders(`/storage/file.${extension}`, `file.${extension}`)["Content-Disposition"], /^inline/);
    assert.match(diskMediaHeaders(`/storage/file.${extension}`, `file.${extension}`, true)["Content-Disposition"], /^attachment/);
  }
  assert.ok(!diskMediaHeaders("/storage/file.png", "quoted\"\r\n.png")["Content-Disposition"].includes("\r"));
});

test("range parser handles bounded/open/suffix ranges and rejects unsafe or multipart requests", () => {
  assert.deepEqual(parseByteRange("bytes=2-4", 10), { offset: 2, length: 3 });
  assert.deepEqual(parseByteRange("bytes=8-", 10), { offset: 8, length: 2 });
  assert.deepEqual(parseByteRange("bytes=-3", 10), { offset: 7, length: 3 });
  assert.deepEqual(parseByteRange("bytes=0-999", 10), { offset: 0, length: 10 });
  for (const range of ["bytes=10-", "bytes=4-2", "bytes=-0", "bytes=0-1,4-5", "bytes=x-y", "bytes=9007199254740993-"]) assert.throws(() => parseByteRange(range, 10));
  assert.throws(() => parseByteRange("bytes=0-0", 0));
  assert.equal(permitsRange('"old"', '"current"', new Date()), false);
  assert.equal(permitsRange('W/"current"', '"current"', new Date()), false);
  assert.equal(authenticatedMediaUrl("/api/file/abc?action=download&accessUrl=true"), "/api/file/abc?action=download");
  const filePath = "/api/file/123456789012345678901234";
  assert.equal(authenticatedMediaUrl(filePath + "?accessUrl=true", "Family photo.jpg"), filePath + "/Family%20photo.jpg");
  assert.equal(authenticatedMediaUrl(filePath + "/old.jpg?accessUrl=true&action=download", "नई photo #1.jpg"), filePath + "/" + encodeURIComponent("नई photo #1.jpg") + "?action=download");
  assert.equal(authenticatedMediaUrl("/api/share/public/token/stream?ticket=opaque&accessUrl=true", "photo.jpg"), "/api/share/public/token/stream?ticket=opaque");
  assert.match(mediaHeaders("bad.html", false).disposition, /^attachment/);
  assert.ok(!mediaHeaders("quoted'\r\nname.png", false).disposition.includes("\r"));
});

test("Worker checks live permission before R2, supports ranges/HEAD, and never redirects or caches", async () => {
  const url = "https://api.example.test/api/file/123456789012345678901234";
  let status = 200, authorized = false, heads = 0, gets = 0;
  const env = { MEDIA_GATEWAY_SECRET: "x".repeat(40), PRIVATE_FILES: {
    head: async () => { assert.ok(authorized); heads++; return { size: 10, etag: "version", httpEtag: '"version"', uploaded: new Date(0) }; },
    get: async (_key, options) => { assert.ok(authorized); gets++; assert.deepEqual(options.onlyIf, { etagMatches: "version" }); return { body: options.range ? "234" : "0123456789" }; },
  } };
  const origin = async (request) => {
    assert.equal(request.headers.get("x-meghvault-media-gateway"), env.MEDIA_GATEWAY_SECRET);
    authorized = status === 200;
    return new Response(JSON.stringify({ key: "storage/test.txt", contentType: "text/plain", disposition: "inline" }), { status, headers: { "X-MeghVault-Media": "authorized" } });
  };
  assert.equal((await handleMedia(new Request(url), env, origin)).status, 401);
  assert.equal(heads, 0);
  const request = (extra = {}) => new Request(url, { headers: { cookie: "sid=valid", ...extra } });
  const response = await handleMedia(request({ range: "bytes=2-4" }), env, origin);
  assert.equal(response.status, 206); assert.equal(await response.text(), "234");
  assert.equal(response.headers.get("content-range"), "bytes 2-4/10");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.headers.get("x-meghvault-media"), null);
  assert.equal((await handleMedia(new Request(url, { method: "HEAD", headers: { cookie: "sid=valid" } }), env, origin)).status, 200);
  assert.equal(gets, 1);
  assert.equal((await handleMedia(request({ range: "bytes=10-" }), env, origin)).status, 416);
  const previousHeads = heads;
  for (status of [401, 403, 404, 500]) assert.equal((await handleMedia(request(), env, origin)).status, status === 500 ? 503 : status);
  assert.equal(heads, previousHeads);
  const error = await handleMedia(request(), env, async () => { throw new Error("origin offline"); });
  assert.equal(error.status, 503); assert.equal(heads, previousHeads);
  assert.equal((await handleMedia(request(), { ...env, MEDIA_GATEWAY_SECRET: "" }, origin)).status, 503);
  let cleanHeader;
  await handleMedia(new Request(url + "/thumbnail", { headers: { "x-meghvault-media-gateway": "forged" } }), env, async req => { cleanHeader = req.headers.get("x-meghvault-media-gateway"); return new Response(); });
  assert.equal(cleanHeader, null);
});

test("Worker uses manual fetch and rejects redirects for authorization and passthrough", async () => {
  const url = "https://app.example.test/api/file/123456789012345678901234";
  const env = { MEDIA_GATEWAY_SECRET: "x".repeat(40), PRIVATE_FILES: {} };
  for (const suffix of ["", "?accessUrl=true", "/thumbnail"]) {
    for (const status of [301, 302, 303, 307, 308]) {
      let calls = 0;
      const response = await handleMedia(new Request(url + suffix, { headers: { cookie: "sid=test" } }), env, async (request, options) => {
        calls++;
        assert.equal(request.redirect, "manual");
        assert.equal(options.redirect, "manual");
        return new Response(null, { status, headers: { location: "https://untrusted.example/" } });
      });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("location"), null);
      assert.equal(calls, 1);
    }
    const unchanged = await handleMedia(new Request(url + suffix, { headers: { cookie: "sid=test" } }), env, async () => new Response(null, { status: suffix ? 304 : 401 }));
    assert.equal(unchanged.status, suffix ? 304 : 401);
  }
});

test("Worker preserves Cloudflare visitor IP for authorization and passthrough without trusting client forwarding headers", async () => {
  const url = "https://app.example.test/api/file/123456789012345678901234";
  const env = { MEDIA_GATEWAY_SECRET: "x".repeat(40), PRIVATE_FILES: {} };
  for (const visitorIp of ["203.0.113.20", "2001:db8::20", null]) {
    for (const path of [url, url + "/thumbnail"]) {
      let calls = 0;
      const headers = new Headers({ cookie: "sid=valid", "x-real-ip": "198.51.100.99", "x-forwarded-for": "198.51.100.99", "x-meghvault-media-gateway": "forged" });
      if (visitorIp) headers.set("cf-connecting-ip", visitorIp);
      const response = await handleMedia(new Request(path, { headers }), env, async (request) => {
        calls++;
        assert.equal(request.headers.get("x-real-ip"), visitorIp);
        assert.equal(request.headers.get("x-meghvault-media-gateway"), path === url ? env.MEDIA_GATEWAY_SECRET : null);
        return new Response(null, { status: 403 });
      });
      assert.equal(response.status, 403);
      assert.equal(calls, 1);
    }
  }
});

test("HTTP private files reject copied links, IDOR and revoked sessions; origin streams ranges and returns stable URLs", async () => {
  process.env.MY_SECERT_KEY ||= randomBytes(32).toString("hex");
  process.env.R2_BUCKET_NAME ||= "test"; process.env.R2_ENDPOINT ||= "https://example.invalid";
  process.env.R2_ACCESS_KEY_ID ||= "test"; process.env.R2_SECRET_ACCESS_KEY ||= "test";
  const oldSecret = process.env.MEDIA_GATEWAY_SECRET;
  const oldDb = mongoose.connection.db;
  Reflect.set(mongoose.connection, "db", { collection: () => ({ findOneAndUpdate: async () => ({ count: 1 }) }) });
  process.env.MEDIA_GATEWAY_SECRET = "g".repeat(40);
  const owner = "222222222222222222222222", fileId = "123456789012345678901234";
  let actor = owner, active = true, storageCalls = 0;
  const file = { _id: new mongoose.Types.ObjectId(fileId), userId: owner, name: "notes.txt", storageKey: "storage/notes.txt", storageProvider: "r2" };
  const old = { session: Session.findById, user: User.findById, touch: Session.updateOne, file: File.findById, share: Share.findOne };
  const oldActivity = Activity.findOne, oldCreateActivity = Activity.create;
  Activity.findOne = (() => ({ sort: async () => null })) as any;
  Activity.create = (async () => ({})) as any;
  Session.findById = (() => ({ lean: async () => active ? { userId: actor, expiresAt: new Date(Date.now()+60_000), browserName: "test", deviceType: "desktop", osName: "test", maskedIpAddress: "127.0.0.*" } : null })) as any;
  User.findById = (() => ({ lean: async () => ({ _id: actor, role: "User" }) })) as any;
  Session.updateOne = (async () => ({})) as any;
  File.findById = (() => ({ lean: async () => file })) as any;
  const publicShare: any = { resourceType: "file", resourceId: fileId, ownerId: owner, linkSettings: { shareToken: "PublicLink12", isEnabled: true, visibility: "public", allowDownload: false } };
  Share.findOne = ((query) => ({ lean: async () => query["linkSettings.shareToken"] === "PublicLink12" ? publicShare : null })) as any;
  const client = storageClient("r2"), oldSend = client.send;
  client.send = (async (command) => {
    storageCalls++;
    if (command.constructor.name === "HeadObjectCommand") return { ContentLength: 10, ETag: '"version"', LastModified: new Date(0) };
    assert.equal(command.input.Range, "bytes=2-4");
    return { Body: Readable.from([Buffer.from("234")]) };
  }) as any;
  const app = createHttpApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as any).port}/api/file/${fileId}`;
  const sign = createRequire(import.meta.url)("cookie-signature").sign;
  const cookie = "sid=" + encodeURIComponent("s:" + sign(Buffer.from(owner).toString("base64url"), process.env.MY_SECERT_KEY));
  try {
    assert.equal((await fetch(url)).status, 401);
    let response = await fetch(url + "?accessUrl=true", { headers: { cookie } });
    const access = await response.json();
    assert.deepEqual(access, { url: `/api/file/${fileId}/notes.txt`, expiresIn: null });
    assert.equal(storageCalls, 0);
    response = await fetch(new URL(access.url, url), { headers: { cookie, range: "bytes=2-4" } });
    assert.equal(response.status, 206); assert.equal(await response.text(), "234");
    assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal((await fetch(url, { method: "HEAD", headers: { cookie } })).headers.get("content-length"), "10");
    assert.equal((await fetch(url, { headers: { cookie, range: "bytes=10-" } })).status, 416);
    const before = storageCalls;
    response = await fetch(url, { headers: { cookie, "x-meghvault-media-gateway": process.env.MEDIA_GATEWAY_SECRET } });
    assert.equal(response.headers.get("x-meghvault-media"), "authorized");
    assert.equal((await response.json()).key, "storage/notes.txt");
    assert.equal(storageCalls, before);
    assert.equal((await fetch(url, { headers: { cookie, "x-meghvault-media-gateway": "forged" } })).status, 403);
    actor = "333333333333333333333333";
    assert.equal((await fetch(url, { headers: { cookie } })).status, 403);
    assert.equal(storageCalls, before);
    actor = owner; active = false;
    assert.equal((await fetch(url, { headers: { cookie } })).status, 401);
    const publicUrl = url.replace(`/file/${fileId}`, "/share/public/PublicLink12/stream");
    response = await fetch(publicUrl, { headers: { range: "bytes=2-4" } });
    assert.equal(response.status, 206); assert.equal(await response.text(), "234");
    assert.equal(response.headers.get("location"), null);
    assert.equal((await fetch(publicUrl + "?action=download")).status, 403);
    publicShare.linkSettings.isEnabled = false;
    assert.equal((await fetch(publicUrl)).status, 404);
  } finally {
    await new Promise(resolve => setImmediate(resolve));
    Activity.findOne = oldActivity; Activity.create = oldCreateActivity;
    Reflect.set(mongoose.connection, "db", oldDb);
    Session.findById = old.session; User.findById = old.user; Session.updateOne = old.touch; File.findById = old.file; Share.findOne = old.share; client.send = oldSend;
    if (oldSecret === undefined) delete process.env.MEDIA_GATEWAY_SECRET; else process.env.MEDIA_GATEWAY_SECRET = oldSecret;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
