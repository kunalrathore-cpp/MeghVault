import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getSession,
  requireSession,
  safeReturnTo,
} from "../../../lib/auth/session";
test("SPA guards preserve cookies, verify sessions per navigation and deny non-admin access", async (t) => {
  process.env.VITE_API_BASE_URL = "http://localhost:4000/api";
  let role = "User",
    status = 200;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init?: RequestInit) => {
      assert.equal(init?.credentials, "include");
      assert.equal(init?.cache, "no-store");
      return Response.json({ role }, { status });
    },
  );
  const request = (pathname: string) => ({
    request: new Request(`https://app.example${pathname}`),
  });
  assert.deepEqual(await requireSession(request("/directory")), {
    role: "User",
  });
  await assert.rejects(
    requireSession(request("/admin")),
    (e) => e instanceof Response && e.status === 403,
  );
  role = "Admin";
  assert.deepEqual(await requireSession(request("/admin/users/123")), {
    role: "Admin",
  });
  status = 401;
  assert.equal(await getSession(), null);
  await assert.rejects(
    requireSession(request("/settings")),
    (e) => e instanceof Response && e.headers.get("location") === "/auth",
  );
  status = 503;
  await assert.rejects(requireSession(request("/directory")), /unavailable/);
  assert.ok(mock.mock.callCount() >= 6);
  delete process.env.VITE_API_BASE_URL;
});
test("auth return destinations only allow existing public share routes", () => {
  for (const value of [
    null,
    "https://evil.example",
    "//evil.example",
    "/admin",
    "/share/../../admin",
  ])
    assert.equal(safeReturnTo(value), "/");
  assert.equal(safeReturnTo("/share/abc123"), "/share/abc123");
});

test("relative API requests keep session checks on the frontend origin after a refresh", async (t) => {
  const previousBase = process.env.VITE_API_BASE_URL;
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  process.env.VITE_API_BASE_URL = "/api";
  t.after(() => {
    if (previousBase === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previousBase;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  });
  let expectedOrigin = "";
  t.mock.method(globalThis, "fetch", async (url: unknown, init?: RequestInit) => {
    assert.equal(url, `${expectedOrigin}/api/user/session`);
    assert.equal(init?.credentials, "include");
    assert.equal(init?.cache, "no-store");
    return Response.json({ role: "User" });
  });
  for (const origin of ["http://localhost:3000", "http://127.0.0.1:3000"]) {
    expectedOrigin = origin;
    Object.defineProperty(globalThis, "window", { value: { location: { origin } }, configurable: true });
    assert.deepEqual(await requireSession({ request: new Request(`${origin}/directory`) }), { role: "User" });
  }
});
