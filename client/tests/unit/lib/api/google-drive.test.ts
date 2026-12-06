import assert from "node:assert/strict";
import { test } from "node:test";
import { disconnectGoogleDrive, importGoogleDriveItem } from "../../../../lib/api/integrations/google-drive/google-drive";

const item = { id: "drive-folder", name: "Certificates", mimeType: "application/vnd.google-apps.folder" };

test("disconnect clears the saved connection through the authenticated POST endpoint and surfaces failures", async () => {
  const originalFetch = globalThis.fetch;
  const originalBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:4000/api";
  try {
    const controller = new AbortController();
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), "http://localhost:4000/api/google-drive/disconnect");
      assert.equal(options?.method, "POST");
      assert.equal(options?.credentials, "include");
      assert.equal(options?.cache, "no-store");
      assert.equal(options?.signal, controller.signal);
      return new Response(null, { status: 200 });
    };
    await disconnectGoogleDrive(controller.signal);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: "Could not clear connection" }), { status: 500, headers: { "Content-Type": "application/json" } });
    await assert.rejects(() => disconnectGoogleDrive(), /Could not clear connection/);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = originalBase;
  }
});

async function withProgressStream(chunks: string[], run: () => Promise<void>) {
  const originalFetch = globalThis.fetch;
  const originalBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "http://localhost:4000/api";
  globalThis.fetch = async () => new Response(new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  }), { headers: { "Content-Type": "application/x-ndjson" } });
  try { await run(); }
  finally {
    globalThis.fetch = originalFetch;
    if (originalBase === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
    else process.env.NEXT_PUBLIC_API_BASE_URL = originalBase;
  }
}

test("a committed folder completion after 99 percent succeeds across stream chunks", async () => {
  const progress = JSON.stringify({ type: "progress", completed: 12, total: 12, percent: 99 }) + "\n";
  const completion = JSON.stringify({ type: "complete", importedFolders: [{ id: "folder-id", directory: { name: "Certificates", size: "17700000" } }], failedItems: [] });
  await withProgressStream([progress, completion.slice(0, 25), completion.slice(25)], async () => {
    const percentages: number[] = [];
    const result = await importGoogleDriveItem(item, null, { onProgress: (event) => percentages.push(event.percent!) });
    assert.deepEqual(percentages, [99]);
    assert.equal(result.type, "complete");
    assert.equal(result.importedFolders?.length, 1);
  });
});

test("an actually truncated import still requires server confirmation", async () => {
  await withProgressStream([JSON.stringify({ type: "progress", completed: 12, total: 12, percent: 99 }) + "\n"], async () => {
    await assert.rejects(() => importGoogleDriveItem(item, null), /before the server confirmed completion/);
  });
});

test("an explicit import error is not treated as a completed import", async () => {
  await withProgressStream([JSON.stringify({ type: "error", error: "Storage quota exceeded" }) + "\n"], async () => {
    await assert.rejects(() => importGoogleDriveItem(item, null), /Storage quota exceeded/);
  });
});
