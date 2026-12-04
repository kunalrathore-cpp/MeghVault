import "dotenv/config";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import User from "../../models/user.model.js";
import Directory from "../../models/directory.model.js";
import File from "../../models/file.model.js";
import Session from "../../models/session.model.js";
import { cleanExpiredUploads } from "../../services/directUpload.service.js";
import { inspectObject } from "../../services/objectStorage.service.js";

if (!process.argv.includes("--run")) throw new Error("Pass --run to verify the running local API with isolated fixtures.");
const base = `http://127.0.0.1:${process.env.PORT || 4000}/api`;
const userId = new mongoose.Types.ObjectId();
const rootId = new mongoose.Types.ObjectId();
const ids: mongoose.Types.ObjectId[] = [];
await mongoose.connect(process.env.MONGO_URI!);
try {
  await User.create({ _id: userId, email: `r2-http-${userId}@example.com`, rootDirId: rootId, authProvider: { emailAuth: true }, maxUploadSize: 1024n, maxStorageInBytes: 4096n });
  await Directory.create({ _id: rootId, name: "R2 HTTP fixture", userId, parentDirId: null });
  const session = await Session.create({ userId, expiresAt: new Date(Date.now() + 10 * 60_000) });
  const value = Buffer.from(String(session._id)).toString("base64url");
  const signature = createHmac("sha256", process.env.MY_SECERT_KEY!).update(value).digest("base64").replace(/=+$/, "");
  const cookie = `sid=${encodeURIComponent(`s:${value}.${signature}`)}`;
  const request = (path: string, body?: unknown, authenticated = true) => fetch(base + path, {
    method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json", Origin: new URL(process.env.CLIENT_URL || "http://localhost:3000").origin, ...(authenticated ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30_000),
  });
  assert.equal((await request("/file/uploads/initiate", { name: "fixture.bin", size: 32 }, false)).status, 401);
  assert.equal((await request("/file/uploads/initiate", { name: "large.bin", size: 1025 })).status, 413);
  const permissionResponse = await request("/file/uploads/initiate", { name: "fixture.bin", size: 32 });
  assert.equal(permissionResponse.status, 200);
  const permission = await permissionResponse.json() as any;
  ids.push(new mongoose.Types.ObjectId(permission.sessionId));
  assert.equal(permission.protocol, "multipart", "The running server must use R2.");
  const preflight = await fetch(permission.parts[0].url, { method: "OPTIONS", headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": "content-type" } });
  assert.equal(preflight.headers.get("access-control-allow-origin"), "http://localhost:3000");
  const body = new Uint8Array(32).fill(41);
  assert.equal((await fetch(permission.parts[0].url, { method: "PUT", body })).ok, true);
  assert.equal((await request(`/file/uploads/${permission.sessionId}/complete`, {})).status, 200);
  assert.equal((await request(`/file/uploads/${permission.sessionId}/complete`, {})).status, 200);
  assert.equal(await File.countDocuments({ userId }), 1);
  const file = await File.findById(permission.sessionId).lean();
  assert.equal(file?.storageProvider, "r2");
  const access = await request(`/file/${permission.sessionId}?accessUrl=true`);
  assert.equal(access.status, 200);
  const { url } = await access.json() as any;
  assert.ok(new URL(url).hostname.endsWith(".r2.cloudflarestorage.com"));
  const read = await fetch(url);
  assert.equal(read.status, 200);
  assert.deepEqual(new Uint8Array(await read.arrayBuffer()), body);
  assert.equal((await request("/user/")).status, 200);
  await File.deleteOne({ _id: file!._id });
  await assert.rejects(() => inspectObject(file!.storageKey!, "r2"));
  console.log("PASS: running HTTP API authentication, size limits, R2 protocol, upload CORS, completion retry, signed read and permanent deletion.");
} finally {
  await mongoose.connection.db!.collection("upload_sessions").updateMany({ _id: { $in: ids } }, { $set: { expiresAt: new Date(0) } });
  await cleanExpiredUploads({ sessionIds: ids });
  await File.deleteMany({ userId });
  await Directory.deleteMany({ userId });
  await Session.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
  await mongoose.connection.db!.collection("storage_reservations").deleteMany({ userId });
  await mongoose.connection.db!.collection("upload_sessions").deleteMany({ _id: { $in: ids } });
  await mongoose.connection.db!.collection("activities").deleteMany({ userId });
  await mongoose.disconnect();
}
