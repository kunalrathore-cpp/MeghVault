import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import express from "express";
import { MongoRateLimitStore } from "../../services/rateLimitStore.service.js";
import { acquireThrottleLease } from "../../services/throttleLease.service.js";
import { createRateLimiter } from "../../middlewares/rateLimit.middleware.js";

if (!process.argv.includes("--run")) throw new Error("Pass --run to verify shared protection using isolated temporary records.");
const scope = `verification-${randomUUID()}`;
await mongoose.connect(process.env.MONGO_URI!, { serverSelectionTimeoutMS: 10_000 });
const db = mongoose.connection.db!;
const counters = db.collection<{ _id: string; count: number; expiresAt: Date }>("api_rate_limits");
const leases = db.collection<{ _id: string; leases: { id: string; expiresAt: Date }[]; expiresAt: Date }>("api_throttle_leases");
try {
  await db.collection("api_rate_limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await db.collection("api_throttle_leases").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const stores = [new MongoRateLimitStore(scope, 60_000), new MongoRateLimitStore(scope, 60_000)];
  const hits = await Promise.all(Array.from({ length: 30 }, (_, i) => stores[i % 2].increment("test-account")));
  assert.equal(Math.max(...hits.map((hit) => hit.totalHits)), 30);
  const attempts = await Promise.all(Array.from({ length: 12 }, () => acquireThrottleLease(scope, "test-account", 2)));
  const admitted = attempts.filter((lease) => lease !== null);
  assert.equal(admitted.length, 2, "shared atomic semaphore must admit exactly two concurrent jobs");
  await admitted[0]!.renew();
  await admitted[0]!.release();
  const replacement = await acquireThrottleLease(scope, "test-account", 2);
  assert.ok(replacement);
  await Promise.all([replacement.release(), admitted[1]!.release()]);
  // Expired leases must stop counting before Mongo's asynchronous TTL sweep.
  await leases.updateOne({ _id: { $regex: `^${scope}:` } },
    { $set: { leases: [{ id: "crashed-worker", expiresAt: new Date(0) }] } });
  const recovered = await acquireThrottleLease(scope, "test-account", 1);
  assert.ok(recovered);
  await recovered.release();

  const app = express();
  app.use(createRateLimiter({ name: `${scope}-http`, windowMs: 60_000, max: 2, message: "Slow down" }));
  app.use(express.json());
  app.post("/", (_req, res) => res.json({ ok: true }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as import("node:net").AddressInfo;
  const url = `http://127.0.0.1:${address.port}/`;
  try {
    assert.equal((await fetch(url, { method: "OPTIONS" })).status, 200);
    for (let i = 0; i < 2; i++) assert.equal((await fetch(url, { method: "POST" })).status, 200);
    const blocked = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: "malformed" });
    assert.equal(blocked.status, 429, "rate admission must precede body parsing");
    assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  } finally { await new Promise<void>((resolve) => server.close(() => resolve())); }
  console.log("Shared counters, concurrent leases, release, crash expiry, preflight, and HTTP 429 verification passed.");
} finally {
  // Scope is a generated UUID; only this verification's records are removed.
  await counters.deleteMany({ _id: { $regex: `^${scope}` } });
  await leases.deleteMany({ _id: { $regex: `^${scope}:` } });
  await mongoose.disconnect();
}
