import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createHttpApp } from "../../../httpApp.js";
import Session from "../../../models/session.model.js";
import User from "../../../models/user.model.js";

test("session probe checks live sessions and roles without requiring storage/profile work", async () => {
  process.env.MY_SECERT_KEY ||= randomBytes(32).toString("hex");
  const id = "123456789012345678901234";
  let active = true, expired = false, role = "User";
  const original = { session: Session.findById, user: User.findById, touch: Session.updateOne, remove: Session.deleteOne };
  Session.findById = (() => ({ lean: async () => active ? {
    _id: id, userId: id, createdAt: new Date(), expiresAt: new Date(expired ? 0 : Date.now() + 60_000),
  } : null })) as any;
  // Intentionally omit quota/root-directory data: a full-profile read would fail.
  User.findById = (() => ({ lean: async () => ({ _id: id, role, email: "private@example.test", integrations: { secret: "hidden" } }) })) as any;
  Session.updateOne = (() => Promise.resolve({ matchedCount: 1 })) as any;
  Session.deleteOne = (() => Promise.resolve({ deletedCount: 1 })) as any;
  const server = createHttpApp().listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}/api/user/session`;
  const sign = createRequire(import.meta.url)("cookie-signature").sign;
  const cookie = "sid=" + encodeURIComponent("s:" + sign(Buffer.from(id).toString("base64url"), process.env.MY_SECERT_KEY));
  try {
    assert.equal((await fetch(url)).status, 401);
    const publicUrl = url.replace(/session$/, "session-status");
    const guest = await fetch(publicUrl);
    assert.equal(guest.status, 200);
    assert.equal(guest.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await guest.json(), { role: null });
    const invalid = await fetch(publicUrl, { headers: { cookie: "sid=invalid" } });
    assert.equal(invalid.status, 200);
    assert.deepEqual(await invalid.json(), { role: null });
    for (role of ["User", "Admin", "User"]) {
      const response = await fetch(url, { headers: { cookie } });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await response.json(), { role });
      const publicResponse = await fetch(publicUrl, { headers: { cookie } });
      assert.equal(publicResponse.status, 200);
      assert.equal(publicResponse.headers.get("cache-control"), "private, no-store");
      assert.deepEqual(await publicResponse.json(), { role });
    }
    assert.equal((await fetch(url, { method: "HEAD", headers: { cookie } })).status, 200);
    active = false;
    assert.equal((await fetch(url, { headers: { cookie } })).status, 401);
    const revoked = await fetch(publicUrl, { headers: { cookie } });
    assert.equal(revoked.status, 200);
    assert.deepEqual(await revoked.json(), { role: null });
    active = true; expired = true;
    assert.equal((await fetch(url, { headers: { cookie } })).status, 401);
    const stale = await fetch(publicUrl, { headers: { cookie } });
    assert.equal(stale.status, 200);
    assert.deepEqual(await stale.json(), { role: null });
    assert.ok(stale.headers.get("set-cookie")?.includes("sid="));
  } finally {
    Session.findById = original.session; User.findById = original.user;
    Session.updateOne = original.touch; Session.deleteOne = original.remove;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
