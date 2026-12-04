import "dotenv/config";
import { randomUUID } from "node:crypto";
import { GetBucketCorsCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { storageClient, storageBucket } from "../../services/storageProvider.service.js";
import { createMultipart, signPart, inspectParts, finishMultipart, abortMultipart } from "../../services/multipartStorage.service.js";
import { inspectObject, objectUrl, deleteObject, copyObject } from "../../services/objectStorage.service.js";

async function main() {
  await storageClient("r2").send(new HeadBucketCommand({ Bucket: storageBucket("r2") }));
  console.log("R2 bucket access verified.");
  try {
    const result = await storageClient("r2").send(new GetBucketCorsCommand({ Bucket: storageBucket("r2") }));
    console.log(JSON.stringify({ cors: result.CORSRules }));
  } catch { console.log("Bucket CORS configuration could not be read with this token; browser verification is required."); }
  if (!process.argv.includes("--probe")) return;
  const key = `storage/_migration-probe/${randomUUID()}.txt`;
  const copied = `${key}.copy`;
  let uploadId: string | undefined;
  try {
    uploadId = await createMultipart(key, "text/plain", randomUUID(), "r2");
    const url = await signPart(key, uploadId, 1, 3, "r2");
    const invalid = await fetch(url, { method: "PUT", body: "four", signal: AbortSignal.timeout(30_000) });
    await invalid.body?.cancel();
    if (invalid.ok) throw new Error("BLOCKER: R2 accepted a part with the wrong signed size.");
    if (invalid.status !== 403) throw new Error(`Unexpected wrong-size response: ${invalid.status}`);
    console.log("Wrong-size signed upload rejected (403).");
    const valid = await fetch(url, { method: "PUT", body: "abc", signal: AbortSignal.timeout(30_000) });
    await valid.body?.cancel();
    if (!valid.ok) throw new Error(`Correct-size upload failed (${valid.status}).`);
    const parts = await inspectParts(key, uploadId, "r2");
    if (parts.length !== 1 || parts[0].Size !== 3) throw new Error("Part size verification failed.");
    await finishMultipart(key, uploadId, parts, "r2");
    const head = await inspectObject(key, "r2");
    if (head.ContentLength !== 3 || head.ContentType !== "text/plain") throw new Error("Object verification failed.");
    const read = await fetch(await objectUrl(key, "original.txt", false, "r2"), { signal: AbortSignal.timeout(30_000) });
    if (!read.ok || await read.text() !== "abc") throw new Error("Signed read failed.");
    await copyObject(key, copied, head.ETag, "r2");
    if ((await inspectObject(copied, "r2")).ContentLength !== 3) throw new Error("Copy verification failed.");
    const replay = await fetch(url, { method: "PUT", body: "abc", signal: AbortSignal.timeout(30_000) });
    await replay.body?.cancel();
    if (replay.ok) throw new Error("Completed multipart permission was replayable.");
    console.log("Multipart size verification, completion, signed GET, copy and replay checks passed.");
  } finally {
    if (uploadId) await abortMultipart(key, uploadId, "r2");
    await deleteObject(key, { provider: "r2" });
    await deleteObject(copied, { provider: "r2" });
  }
}
main().catch((error) => { console.error("R2 check failed:", error.name, error.message); process.exitCode = 1; });
