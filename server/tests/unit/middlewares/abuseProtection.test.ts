import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import mongoose from "mongoose";
import { getClientIdentifier, getIpIdentifier } from "../../../middlewares/rateLimit.middleware.js";
import { createThrottler, sharedThrottleStore, trackThrottledWork } from "../../../middlewares/throttler.middleware.js";
import { MongoRateLimitStore } from "../../../services/rateLimitStore.service.js";
import { positiveIntegerSetting } from "../../../config/abuseProtection.js";

function response() {
  const res: any = new EventEmitter();
  res.headers = {}; res.statusCode = 200;
  res.set = (key, value) => { res.headers[key] = value; return res; };
  res.status = (status) => { res.statusCode = status; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
}

test("verified accounts survive session/IP changes; forged or expired cookies do not create identities", () => {
  const base = { ip: "192.0.2.1", signedCookies: { sid: "expired" } };
  assert.equal(getClientIdentifier(base), getIpIdentifier(base));
  assert.equal(getClientIdentifier({ ...base, foundUser: { _id: "user" } }), getClientIdentifier({ ip: "198.51.100.4", foundUser: { _id: "user" } }));
  assert.equal(getIpIdentifier({ ip: "2001:db8::1" }), getIpIdentifier({ ip: "2001:db8::abcd" }));
});

test("shared rate store handles first-write races, windows, privacy, and fails closed", async () => {
  const original = mongoose.connection.db;
  const clock = Date.now;
  let now = 100_001;
  Date.now = () => now;
  const records = new Map<string, any>();
  let first = true;
  Reflect.set(mongoose.connection, "db", { collection: () => ({
    async findOneAndUpdate(filter, update, options) {
      if (first && options.upsert) { first = false; throw Object.assign(new Error(), { code: 11000 }); }
      const record = records.get(filter._id) || { count: 0 };
      record.count++; records.set(filter._id, record); return record;
    },
  }) });
  try {
    const a = new MongoRateLimitStore("login", 60_000), b = new MongoRateLimitStore("login", 60_000);
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? a : b).increment("person@example.com")));
    assert.equal(Math.max(...results.map((r) => r.totalHits)), 20);
    assert.ok(![...records.keys()][0].includes("person@example.com"));
    now = 120_001;
    assert.equal((await a.increment("person@example.com")).totalHits, 1);
    Reflect.set(mongoose.connection, "db", undefined);
    await assert.rejects(a.increment("person@example.com"), { status: 503 });
  } finally { Date.now = clock; Reflect.set(mongoose.connection, "db", original); }
});

test("full token bucket does not accrue time credit and process capacity spans different users", async () => {
  sharedThrottleStore.reset();
  const clock = Date.now;
  let now = 1000;
  Date.now = () => now;
  let released = 0;
  const acquireLease = async () => ({ renew: async () => {}, release: async () => { released++; } });
  const throttle = createThrottler({ name: "test-capacity", maxConcurrent: 1, maxProcessConcurrent: 1,
    bucketCapacity: 1, refillRatePerSec: 1, acquireLease });
  try {
    const record = sharedThrottleStore.get("refill", 1)!;
    now = 100_000;
    sharedThrottleStore.refillTokens(record, 1, 1);
    record.tokens = 0;
    sharedThrottleStore.refillTokens(record, 1, 1);
    assert.equal(record.tokens, 0);
    const req: any = { method: "POST", foundUser: { _id: "one" } }, res = response();
    let admitted = 0;
    await throttle(req, res, () => admitted++);
    const blocked = response();
    await throttle({ method: "POST", foundUser: { _id: "two" } }, blocked, () => admitted++);
    assert.equal(admitted, 1); assert.equal(blocked.statusCode, 503);
    res.emit("finish"); res.emit("close");
    assert.equal(released, 1);
  } finally { Date.now = clock; sharedThrottleStore.reset(); }
});

test("disconnected clients retain slots until async work exits; failed stores deny admission", async () => {
  let releases = 0;
  const throttle = createThrottler({ name: "test-lifetime", acquireLease: async () => ({ renew: async () => {}, release: async () => { releases++; } }) });
  const req: any = { method: "POST", foundUser: { _id: "lifetime" } }, res = response();
  await throttle(req, res, () => {});
  let complete: () => void;
  const work = trackThrottledWork(async () => { await new Promise<void>((resolve) => { complete = resolve; }); });
  const running = work(req, res, () => {});
  res.emit("close"); assert.equal(releases, 0);
  complete!(); await running; assert.equal(releases, 1);
  const failed = createThrottler({ name: "test-fail", acquireLease: async () => { throw new Error("DB offline"); } });
  const blocked = response();
  await failed(req, blocked, () => assert.fail("must fail closed"));
  assert.equal(blocked.statusCode, 503);
});

test("invalid environment values cannot turn rate protection off", () => {
  for (const value of ["0", "-1", "NaN", "10oops", "Infinity"]) {
    process.env.TEST_RATE_VALUE = value;
    assert.throws(() => positiveIntegerSetting("TEST_RATE_VALUE", 5));
  }
  delete process.env.TEST_RATE_VALUE;
  assert.throws(() => createThrottler({ name: "bad", refillRatePerSec: Number.NaN }));
  assert.throws(() => createThrottler({ name: "bad", costPerRequest: 0 }));
});
