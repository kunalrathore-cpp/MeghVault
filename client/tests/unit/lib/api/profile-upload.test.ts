import assert from "node:assert/strict";
import { test } from "node:test";
import { updateAccountProfile } from "../../../../lib/api/account-settings";

const user = { id: "user", name: "Test User", email: "user@example.com", role: "User" };

test("profile photo uploads a Blob directly without a data/blob URL fetch", async (t) => {
  const previousBase = process.env.VITE_API_BASE_URL;
  process.env.VITE_API_BASE_URL = "https://api.example.com/api";
  t.after(() => {
    if (previousBase === undefined) delete process.env.VITE_API_BASE_URL;
    else process.env.VITE_API_BASE_URL = previousBase;
  });
  const photo = new Blob([new Uint8Array([255, 216, 255, 217])], { type: "image/jpeg" });
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    assert.ok(url.startsWith("https://api.example.com/api/"), "CSP must never need to connect to a local image URL");
    assert.equal(init?.credentials, "include");
    calls.push(url.split("/").at(-1)!);
    if (url.endsWith("/initiate")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.purpose, "profile");
      assert.equal(body.contentType, "image/jpeg");
      assert.equal(body.size, photo.size);
      assert.equal(body.name, "profile.jpeg");
      return Response.json({ sessionId: "session", protocol: "multipart", partSize: photo.size, parts: [{ number: 1, size: photo.size, url: "https://storage.example/photo" }] });
    }
    assert.ok(url.endsWith("/complete"));
    return Response.json({ user });
  });
  const previousXhr = globalThis.XMLHttpRequest;
  class UploadRequest {
    status = 200;
    upload = {};
    onload?: () => void;
    open(method: string, url: string) {
      assert.equal(method, "PUT");
      assert.equal(url, "https://storage.example/photo");
    }
    send(body: Blob) {
      assert.ok(body instanceof Blob);
      assert.equal(body.size, photo.size);
      queueMicrotask(() => this.onload?.());
    }
  }
  globalThis.XMLHttpRequest = UploadRequest as unknown as typeof XMLHttpRequest;
  t.after(() => { globalThis.XMLHttpRequest = previousXhr; });
  assert.deepEqual(await updateAccountProfile({ profile: photo }), { user });
  assert.deepEqual(calls, ["initiate", "complete"]);
});

test("invalid or oversized profile photos are rejected before initiating an upload", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Unexpected request"); });
  for (const photo of [new Blob([], { type: "image/jpeg" }), new Blob(["svg"], { type: "image/svg+xml" }), new Blob([new Uint8Array(1024 * 1024 + 1)], { type: "image/jpeg" })]) {
    await assert.rejects(updateAccountProfile({ profile: photo }));
  }
  assert.equal(fetch.mock.callCount(), 0);
});
