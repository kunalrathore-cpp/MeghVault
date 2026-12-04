import "dotenv/config";
import assert from "node:assert/strict";
import { createHmac, randomInt } from "node:crypto";
import mongoose from "mongoose";
import User from "../../models/user.model.js";
import Directory from "../../models/directory.model.js";
import Session from "../../models/session.model.js";
import Share from "../../models/share.model.js";
import { createUserSession } from "../../services/session.service.js";
import OTP from "../../models/otp.model.js";
import File from "../../models/file.model.js";
import { createOtpDigest } from "../../services/otp.service.js";
import { deleteObject } from "../../services/objectStorage.service.js";

if (!process.argv.includes("--run")) throw new Error("Pass --run to exercise the running API with isolated fixture accounts.");
const base = `http://127.0.0.1:${process.env.PORT || 4000}/api`;
const origin = new URL(process.env.CLIENT_URL || "http://localhost:3000").origin;
await mongoose.connect(process.env.MONGO_URI!);
const users = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const roots = users.map(() => new mongoose.Types.ObjectId());
const cookieFor = (id: unknown) => {
  const value = Buffer.from(String(id)).toString("base64url");
  const sig = createHmac("sha256", process.env.MY_SECERT_KEY!).update(value).digest("base64").replace(/=+$/, "");
  return `sid=${encodeURIComponent(`s:${value}.${sig}`)}`;
};
const cookies: string[] = [];
const objectKeys = new Set<string>();
async function request(url: string, method = "GET", body?: unknown, actor = 0, headers: Record<string,string> = {}) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(base + url, { method, headers: { Origin: origin, ...(actor >= 0 ? { Cookie: cookies[actor] } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual", signal: AbortSignal.timeout(15_000) });
    const delay = Number(response.headers.get("Retry-After"));
    if (response.status !== 429 || attempt >= 2 || !Number.isFinite(delay) || delay < 1 || delay > 5) return response;
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, delay * 1000));
  }
}
async function ok(url: string, method = "GET", body?: unknown, actor = 0, headers?: Record<string,string>) {
  const res = await request(url, method, body, actor, headers);
  assert.ok(res.ok, `${method} ${url}: HTTP ${res.status} ${await res.clone().text()}`);
  return res.json();
}
try {
  for (let i = 0; i < users.length; i++) {
    await User.create({ _id: users[i], email: `workspace-${users[i]}@example.com`, rootDirId: roots[i], authProvider: { emailAuth: true } });
    await Directory.create({ _id: roots[i], name: "Workspace fixture", userId: users[i], parentDirId: null });
    cookies.push(cookieFor((await Session.create({ userId: users[i], expiresAt: new Date(Date.now() + 10 * 60_000) }))._id));
  }
  if (!process.argv.includes("--final-checks")) {
  for (const url of ["/user/", "/user/preferences", "/user/subscription", "/user/sessions", "/dashboard", "/directory", "/recent", "/starred", "/trash", "/share/shared-with-me", "/imports/availability", "/google-drive/status", "/google-photos/status", "/github/status"]) await ok(url);
  assert.equal((await request("/admin/stats")).status, 403);
  assert.equal((await request("/user/profile", "PATCH", { role: "Admin" })).status, 400);
  await ok("/user/preferences", "PATCH", { displayMode: "dark", glassIntensity: 35 });
  assert.equal((await ok("/user/preferences")).preferences.glassIntensity, 35);
  console.log("PASS: live account, preferences, subscription, dashboard, activity, sessions, provider status, admin denial and mass-assignment checks");

  await ok("/directory", "POST", undefined, 0, { dirname: "Workspace smoke folder" });
  const folder = await Directory.findOne({ userId: users[0], name: "Workspace smoke folder" }).lean();
  assert.ok(folder);
  const id = String(folder._id);
  assert.equal((await request(`/directory/${id}`, "GET", undefined, 1)).status, 403);
  await ok(`/directory/${id}`, "PATCH", { newDirName: "Renamed smoke folder" });
  await ok(`/directory/${id}/color`, "PATCH", { color: "green" });
  await ok("/starred/toggle", "POST", { resourceType: "directory", resourceId: id });
  assert.ok((await ok("/starred/ids")).starredIds.includes(id));
  await ok(`/details/directory/${id}`);
  console.log("PASS: folder creation, cross-user denial, rename, color, starring and details");

  await ok(`/share/directory/${id}/collaborators`, "POST", { email: `workspace-${users[1]}@example.com`, role: "viewer" });
  await ok(`/directory/${id}`, "GET", undefined, 1);
  assert.equal((await request(`/directory/${id}`, "PATCH", { newDirName: "forbidden" }, 1)).status, 403);
  await ok(`/share/directory/${id}/link`, "PATCH", { isEnabled: true, visibility: "public", allowDownload: false, isPasswordProtected: true, securityKey: "test-key-1234" });
  const share = await Share.findOne({ resourceId: folder._id }).lean();
  const token = share!.linkSettings!.shareToken;
  const locked = await request(`/share/public/${token}`, "GET", undefined, -1);
  assert.ok([200, 401].includes(locked.status));
  assert.equal((await request(`/share/public/${token}/verify-password`, "POST", { password: "wrong-key-1234" }, -1)).status, 401);
  await ok(`/share/public/${token}/verify-password`, "POST", { password: "test-key-1234" }, -1);
  console.log("PASS: collaboration, viewer write denial and public password verification");

  await ok(`/trash/directory/${id}`, "POST", {});
  assert.equal((await request(`/directory/${id}`)).status, 404);
  await ok(`/trash/directory/${id}/restore`, "POST", {});
  await ok(`/directory/${id}`);
  console.log("PASS: trash, inaccessible trashed folder and restore");

  const req: any = { get: () => "workspace-test", ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" } };
  await Promise.all(Array.from({ length: 6 }, () => createUserSession(users[0], { cookie() {} } as any, req, "email")));
  assert.equal(await Session.countDocuments({ userId: users[0] }), 2);
  console.log("PASS: six concurrent successful session creations retain exactly two sessions");
  cookies[0] = cookieFor((await Session.findOne({ userId: users[0] }).lean())!._id);
  }

  const frontend = process.env.TEST_FRONTEND_URL || "http://127.0.0.1:3000";
  for (const page of ["/", "/directory", "/recent", "/starred", "/trash", "/shared", "/settings"]) {
    const response = await fetch(frontend + page, { headers: { Cookie: cookies[0] }, redirect: "manual", signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, `frontend ${page}`);
    await response.body?.cancel();
  }
  assert.equal((await fetch(frontend + "/admin", { headers: { Cookie: cookies[0] }, redirect: "manual" })).status, 403);
  assert.equal((await fetch(frontend + "/directory", { redirect: "manual" })).status, 307);
  console.log("PASS: authenticated frontend page responses, non-admin page denial and anonymous redirect (HTTP; not a browser hydration test)");

  const permission = await ok("/file/uploads/initiate", "POST", { name: "account-delete-fixture.txt", size: 0 });
  await ok(`/file/uploads/${permission.sessionId}/complete`, "POST", {});
  const file = await File.findById(permission.sessionId).lean();
  assert.ok(file?.storageKey);
  objectKeys.add(file.storageKey);
  const code = String(randomInt(100000, 1000000));
  const email = `workspace-${users[0]}@example.com`;
  await OTP.create({ email, otp: createOtpDigest(email, code), createdAt: new Date(), attempts: 0 });
  await ok("/user/delete-account/confirm", "POST", { otp: code, confirmationText: "DELETE" });
  assert.equal(await User.countDocuments({ _id: users[0] }), 0);
  assert.equal(await File.countDocuments({ userId: users[0] }), 0);
  assert.equal((await request("/user/")).status, 401);
  console.log("PASS: real transactional fixture-account deletion, metadata cascade and session invalidation; OTP fixture was seeded locally without email");
} finally {
  const db = mongoose.connection.db!;
  for (const key of objectKeys) await deleteObject(key);
  await db.collection("storage_deletion_jobs").deleteMany({ key: { $in: [...objectKeys] } });
  await db.collection("upload_sessions").deleteMany({ ownerId: { $in: users } });
  await db.collection("storage_reservations").deleteMany({ userId: { $in: users } });
  await db.collection("otps").deleteMany({ email: { $in: users.map((id) => `workspace-${id}@example.com`) } });
  await db.collection("shares").deleteMany({ ownerId: { $in: users } });
  for (const name of ["activities", "starreds", "sessions", "files", "directories"]) await db.collection(name).deleteMany({ userId: { $in: users } });
  await User.deleteMany({ _id: { $in: users } });
  await mongoose.disconnect();
}
