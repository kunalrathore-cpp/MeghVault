import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { createHttpApp } from "../../../httpApp.js";
import { routeInventory } from "../../security/routeInventory.js";
import Session from "../../../models/session.model.js";
import User from "../../../models/user.model.js";
import File from "../../../models/file.model.js";
import Share from "../../../models/share.model.js";
import optionalAuth from "../../../middlewares/optionalAuth.middleware.js";
import { authorizeAccess, generateAuthTicket, verifyAuthTicket } from "../../../utils/authorizeAccess.util.js";
import { updateProfileValidator } from "../../../validators/user.validator.js";
import { createSignedToken, verifySignedToken } from "../../../utils/token.util.js";
import { fetchGooglePhotosMedia } from "../../../services/integrations/google-photos/googlePhotosImport.service.js";
import { safeLogError } from "../../../utils/safeLogError.util.js";
const require = createRequire(import.meta.url);
const sign = require("cookie-signature").sign;
const id = "123456789012345678901234";

test("every mounted protected route rejects missing sessions; admin routes reject normal users", async () => {
  process.env.MY_SECERT_KEY ||= randomBytes(32).toString("hex");
  const endpoints = routeInventory();
  assert.ok(endpoints.length > 90);
  const app = createHttpApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;
  const oldSession = Session.findById, oldUser = User.findById, oldTouch = Session.updateOne;
  let role = "User";
  Session.findById = (() => ({ lean: async () => ({ userId: id, createdAt: new Date(), expiresAt: new Date(Date.now()+60_000), browserName: "Test", deviceType: "desktop", osName: "Test", maskedIpAddress: "127.0.0.*" }) })) as any;
  User.findById = (() => ({ lean: async () => ({ _id: id, role }) })) as any;
  Session.updateOne = (() => Promise.resolve({ matchedCount: 1 })) as any;
  const cookie = "sid=" + encodeURIComponent("s:" + sign(Buffer.from(id).toString("base64url"), process.env.MY_SECERT_KEY));
  try {
    for (const endpoint of endpoints.filter((e) => e.access !== "Public")) {
      const url = endpoint.path.replace(/:[\w]+/g, id);
      const response = await fetch(base + url, { method: endpoint.method });
      assert.equal(response.status, 401, `${endpoint.method} ${url}`);
      if (endpoint.method === "GET") assert.equal((await fetch(base + url, { method: "HEAD" })).status, 401, `HEAD ${url}`);
      if (endpoint.access === "Admin") {
        assert.equal((await fetch(base + url, { method: endpoint.method, headers: { Cookie: cookie, Origin: "http://localhost:3000" } })).status, 403, `non-admin ${url}`);
      }
    }
    for (const url of ["/API/ADMIN/users/", `/api/file/${id}%2fother`, "/api/admin/users%2Fother"]) {
      assert.equal((await fetch(base + url)).status, 401, url);
    }
    for (const url of ["/api/setup", "/setup", "/api/install", "/api/bootstrap"]) assert.equal((await fetch(base+url)).status, 404);
    role = "Admin";
    assert.equal((await fetch(base+"/api/admin/setup", { headers: { Cookie: cookie } })).status, 404);
    role = "User";
    assert.equal((await fetch(base+"/api/user/profile", { method: "PATCH", headers: { Cookie: cookie, Origin: "https://attacker.invalid" } })).status, 403);
  } finally {
    Session.findById = oldSession; User.findById = oldUser; Session.updateOne = oldTouch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("expired optional sessions never populate a user, even before TTL removal", async () => {
  const original = Session.findById;
  Session.findById = (() => ({ lean: async () => ({ expiresAt: new Date(0), userId: id }) })) as any;
  try {
    const req: any = { signedCookies: { sid: Buffer.from(id).toString("base64url") } };
    await optionalAuth(req, {}, () => {});
    assert.equal(req.foundUser, null);
  } finally { Session.findById = original; }
});

test("diagnostics omit provider credentials, URLs, stack traces and error messages", () => {
  const error = Object.assign(new Error("Bearer secret-credential"), { code: "ECONNRESET", response: { headers: { Authorization: "secret" } } });
  assert.deepEqual(safeLogError(error), { name: "Error", code: "ECONNRESET" });
});

test("share tokens cannot authorize unrelated objects; owner access remains valid", async () => {
  process.env.MY_SECERT_KEY ||= randomBytes(32).toString("hex");
  const oldFile = File.findById, oldShare = Share.findOne;
  const owner = "222222222222222222222222";
  File.findById = (() => ({ lean: async () => ({ _id: id, userId: owner }) })) as any;
  Share.findOne = ((query) => ({ lean: async () => query["linkSettings.shareToken"] ? ({ resourceType: "file", resourceId: "333333333333333333333333", linkSettings: { isEnabled: true, visibility: "public" } }) : null })) as any;
  try {
    assert.equal((await authorizeAccess({ resourceType: "file", resourceId: id, options: { shareToken: "unrelated" } })).allowed, false);
    assert.equal((await authorizeAccess({ user: { _id: owner } as any, resourceType: "file", resourceId: id })).allowed, true);
    assert.equal(updateProfileValidator.body.safeParse({ name: "x", role: "Admin", isAdmin: true }).success, false);
    const token = createSignedToken({ userId: id });
    assert.equal(verifySignedToken(token).valid, true);
    assert.equal(verifySignedToken(token + ".extra").valid, false);
    assert.equal(verifyAuthTicket(generateAuthTicket(id), id), true);
    assert.equal(verifyAuthTicket(generateAuthTicket(id), owner), false);
  } finally { File.findById = oldFile; Share.findOne = oldShare; }
});

test("media redirects cannot reach private hosts or forward credentials across origins", async () => {
  let calls = 0;
  await assert.rejects(fetchGooglePhotosMedia("https://lh3.googleusercontent.com/photo", {}, async () => {
    calls++; return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/internal" } });
  }), /secure HTTPS/);
  assert.equal(calls, 1);
  const request: typeof fetch = async (url, options) => {
    if (String(url).includes("lh3.")) return new Response(null, { status: 302, headers: { location: "https://lh4.googleusercontent.com/photo" } });
    assert.equal(new Headers(options?.headers).has("authorization"), false);
    return new Response("image");
  };
  assert.equal((await fetchGooglePhotosMedia("https://lh3.googleusercontent.com/photo", { headers: { Authorization: "Bearer sensitive" } }, request)).status, 200);
});
