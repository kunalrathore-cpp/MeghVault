import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { DirectoryLoadError, getDirectoryListing } from "../../../../lib/api/directory";
let previousBase: string | undefined;
beforeEach(() => {
  previousBase = process.env.VITE_API_BASE_URL;
  process.env.VITE_API_BASE_URL = "http://localhost:4000/api";
});
afterEach(() => {
  if (previousBase === undefined) delete process.env.VITE_API_BASE_URL;
  else process.env.VITE_API_BASE_URL = previousBase;
});

test("invalid folder links do not request a listing", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request"); });
  await assert.rejects(getDirectoryListing("abc"), (e) => e instanceof DirectoryLoadError && e.status === 404);
  assert.equal(mock.mock.callCount(), 0);
});

test("directory errors preserve HTTP status for missing, denied, expired and unavailable views", async (t) => {
  let status = 404;
  t.mock.method(globalThis, "fetch", async () => new Response("Gateway error", { status }));
  for (status of [404, 403, 401, 502]) {
    await assert.rejects(getDirectoryListing("a".repeat(24)), (e) => e instanceof DirectoryLoadError && e.status === status);
  }
});
