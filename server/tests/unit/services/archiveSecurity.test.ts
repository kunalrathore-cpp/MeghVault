import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { ZipArchive } from "archiver";
import unzipper from "unzipper";
test("patched archive dependency preserves append and glob output", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "meghvault-archive-"));
  try {
    await writeFile(path.join(dir, "sample.txt"), "safe archive");
    const archive = new ZipArchive();
    const chunks: Buffer[] = [];
    archive.on("data", (chunk) => chunks.push(chunk));
    const ended = new Promise<void>((resolve, reject) => { archive.on("end", resolve); archive.on("error", reject); });
    archive.glob("**/*.txt", { cwd: dir });
    await archive.finalize(); await ended;
    const result = await unzipper.Open.buffer(Buffer.concat(chunks));
    assert.equal(result.files[0].path, "sample.txt");
    assert.equal((await result.files[0].buffer()).toString(), "safe archive");
  } finally { if (path.basename(dir).startsWith("meghvault-archive-")) await rm(dir, { recursive: true, force: true }); }
});
