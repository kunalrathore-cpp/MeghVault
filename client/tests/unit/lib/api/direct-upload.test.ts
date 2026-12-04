import assert from "node:assert/strict";
import { test } from "node:test";
import { directUpload } from "../../../../lib/api/direct-upload";

async function withStorage(size: number, partStatus: number, run: (requests: string[], parts: number[]) => Promise<void>, completeStatus = 200) {
  const originalFetch = globalThis.fetch;
  const originalXhr = globalThis.XMLHttpRequest;
  const requests: string[] = [];
  const parts: number[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requests.push(url);
    const payload = url.endsWith("/initiate")
      ? { sessionId: "session", protocol: "multipart", partSize: 4, parts: Array.from({ length: Math.ceil(size / 4) }, (_, index) => ({ number: index + 1, size: Math.min(4, size - index * 4), url: `https://storage.example/part/${index + 1}` })) }
      : { fileId: "file", status: "ready" };
    return new Response(JSON.stringify(payload), { status: url.endsWith("/complete") ? completeStatus : 200 });
  };
  class StorageRequest {
    status = partStatus;
    timeout = 0;
    upload = { onprogress: undefined as ((event: { loaded: number }) => void) | undefined };
    onload?: () => void;
    onabort?: () => void;
    open(method: string, url: string) {
      assert.equal(method, "PUT");
      assert.ok(url.startsWith("https://storage.example/part/"));
    }
    send(body: Blob) {
      parts.push(body.size);
      queueMicrotask(() => { this.upload.onprogress?.({ loaded: body.size }); this.onload?.(); });
    }
    abort() { this.onabort?.(); }
  }
  globalThis.XMLHttpRequest = StorageRequest as unknown as typeof XMLHttpRequest;
  try { await run(requests, parts); }
  finally {
    globalThis.fetch = originalFetch;
    globalThis.XMLHttpRequest = originalXhr;
  }
}

test("completion rate limiting preserves transferred parts instead of aborting the upload", async () => {
  await withStorage(1, 200, async (requests) => {
    await assert.rejects(directUpload(new Blob(["x"]), "x.txt", null, "file"));
    assert.ok(requests.some((url) => url.endsWith("/complete")));
    assert.ok(!requests.some((url) => url.endsWith("/abort")));
  }, 429);
});

test("direct R2 upload sends signed parts and finalizes after all bytes transfer", async () => {
  await withStorage(6, 200, async (requests, parts) => {
    const progress: number[] = [];
    const result = await directUpload(new Blob(["abcdef"]), "file.txt", null, "file", { onProgress: (event) => progress.push(event.percent) });
    assert.deepEqual(parts, [4, 2]);
    assert.deepEqual(result, { fileId: "file", status: "ready" });
    assert.deepEqual(requests.map((url) => url.split("/").at(-1)), ["initiate", "complete"]);
    assert.equal(progress.at(-1), 100);
  });
});

test("zero-byte R2 upload finalizes without issuing an upload-part request", async () => {
  await withStorage(0, 200, async (requests, parts) => {
    await directUpload(new Blob([]), "empty.txt", null, "file");
    assert.deepEqual(parts, []);
    assert.ok(requests.at(-1)?.endsWith("/complete"));
  });
});

test("a rejected upload part aborts its session and never finalizes", async () => {
  await withStorage(3, 413, async (requests) => {
    await assert.rejects(() => directUpload(new Blob(["abc"]), "file.txt", null, "file"), /rejected an upload part/);
    assert.ok(requests.at(-1)?.endsWith("/abort"));
    assert.equal(requests.some((url) => url.endsWith("/complete")), false);
  });
});
