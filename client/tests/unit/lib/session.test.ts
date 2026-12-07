import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getSession,
  requireSession,
  safeReturnTo,
  SessionUnavailableError,
} from "../../../lib/auth/session";
test("SPA guards preserve cookies, verify sessions per navigation and deny non-admin access", async (t) => {
  process.env.VITE_API_BASE_URL = "http://localhost:4000/api";
  let role: string | null = "User",
    status = 200;
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: unknown, init?: RequestInit) => {
      assert.equal(url, "http://localhost:4000/api/user/session-status");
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
  role = null;
  assert.equal(await getSession(), null);
  await assert.rejects(
    requireSession(request("/settings")),
    (e) => e instanceof Response && e.headers.get("location") === "/auth",
  );
  status = 401;
  assert.equal(await getSession(), null);
  status = 503;
  await assert.rejects(requireSession(request("/directory")), /unavailable/);
  assert.ok(mock.mock.callCount() >= 6);
  delete process.env.VITE_API_BASE_URL;
});

test("network outages stay on the requested route instead of expiring the session", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    assert.ok(init?.signal, "session checks must have a bounded timeout");
    throw new TypeError("Failed to fetch");
  });
  await assert.rejects(requireSession({ request: new Request("https://app.example/directory") }), SessionUnavailableError);
});

test("an aborted navigation is preserved, not reported as an outage", async (t) => {
  const controller = new AbortController();
  controller.abort();
  const aborted = new DOMException("Navigation cancelled", "AbortError");
  t.mock.method(globalThis, "fetch", async () => { throw aborted; });
  await assert.rejects(getSession(controller.signal), (error) => error === aborted);
});

test("session checks recover when the service comes back", async (t) => {
  let available = false;
  t.mock.method(globalThis, "fetch", async () => available
    ? Response.json({ role: "User" })
    : new Response("<html>Bad gateway</html>", { status: 502 }));
  await assert.rejects(getSession(), SessionUnavailableError);
  available = true;
  assert.deepEqual(await getSession(), { role: "User" });
});

test("malformed session probes never grant access or silently sign out", async (t) => {
  let body: unknown;
  t.mock.method(globalThis, "fetch", async () => Response.json(body));
  for (body of [{}, { role: "Owner" }, { role: false }, null]) {
    await assert.rejects(
      requireSession({ request: new Request("https://app.example/directory") }),
      /Unexpected session response/,
    );
  }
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
    assert.equal(url, `${expectedOrigin}/api/user/session-status`);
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
