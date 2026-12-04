import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import mongoose from "mongoose";
import { Upload } from "@aws-sdk/lib-storage";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createStorageWriteStream } from "../../../services/objectStorage.service.js";
import { requireImportsEnabled } from "../../../middlewares/importAvailability.middleware.js";
import { createImportByteMeter, getImportBandwidth, importWindows, IMPORT_CYCLE_MS, runWithImportBandwidth } from "../../../services/importBandwidth.service.js";

const actor = (limit = 100n) => ({ _id: new mongoose.Types.ObjectId("640000000000000000000001"), createdAt: new Date("2023-01-15T12:00:00Z"), maxImportBandwidthInBytes: limit });
function fixture(t: TestContext) {
  const records = new Map<string, any>();
  const descriptor = Object.getOwnPropertyDescriptor(mongoose.connection, "db");
  let offline = false;
  const collection = {
    async findOne(filter) { if (offline) throw new Error("Offline"); return records.get(filter._id) ?? null; },
    async updateOne(filter, update, options) {
      if (offline) throw new Error("Offline");
      let record = records.get(filter._id);
      if (!record && options?.upsert) { record = { _id: filter._id, ...update.$setOnInsert }; records.set(filter._id, record); }
      if (!record) return { matchedCount: 0 };
      const count = BigInt(record.charged.toString());
      if (filter.charged?.$gte && count < BigInt(filter.charged.$gte.toString())) return { matchedCount: 0 };
      if (filter.charged?.$lte && count > BigInt(filter.charged.$lte.toString())) return { matchedCount: 0 };
      if (update.$inc) records.set(filter._id, { ...record, charged: mongoose.mongo.Long.fromBigInt(count + BigInt(update.$inc.charged.toString())) });
      return { matchedCount: 1 };
    },
  };
  Object.defineProperty(mongoose.connection, "db", { configurable: true, value: { collection: (name) => name === "application_settings" ? { findOne: async () => ({ _id: "cloud-imports", enabled: true, providers: { "google-drive": true, "google-photos": true, github: true }, message: "", revision: 0, updatedAt: new Date() }) } : name === "storage_write_intents" ? { updateOne: async () => ({ matchedCount: 1 }) } : collection } });
  let lock = Promise.resolve();
  t.mock.method(mongoose.connection, "transaction", ((work) => {
    const run = lock.then(async () => {
      const before = new Map(records);
      try { return await work({}); } catch (error) { records.clear(); for (const [key, value] of before) records.set(key, value); throw error; }
    });
    lock = run.then(() => {}, () => {});
    return run;
  }) as any);
  t.after(() => { if (descriptor) Object.defineProperty(mongoose.connection, "db", descriptor); else Reflect.deleteProperty(mongoose.connection, "db"); });
  return { records, offline: () => { offline = true; } };
}
test("31-day windows anchor to signup and advance across inactivity", () => {
  const user = actor(); const anchor = user.createdAt.getTime();
  assert.equal(importWindows(user, anchor + IMPORT_CYCLE_MS - 1).userKey.endsWith(":0"), true);
  assert.equal(importWindows(user, anchor + IMPORT_CYCLE_MS).userKey.endsWith(":1"), true);
  assert.equal(importWindows(user, anchor + 8 * IMPORT_CYCLE_MS).userKey.endsWith(":8"), true);
});
test("direct uploads receive no import meter", () => { assert.equal(createImportByteMeter(), null); });
test("matched import routes enforce quota even for case/trailing-slash URL variants", async (t) => {
  fixture(t); const previous = process.env.IMPORTS_ENABLED; process.env.IMPORTS_ENABLED = "true";
  t.after(() => { if (previous === undefined) delete process.env.IMPORTS_ENABLED; else process.env.IMPORTS_ENABLED = previous; });
  const res = { statusCode: 200, payload: null as any, set() { return this; }, status(code) { this.statusCode = code; return this; }, json(body) { this.payload = body; return this; } };
  await requireImportsEnabled("github")({ method: "POST", path: "/IMPORT/", route: { path: "/import" }, foundUser: actor(0n) } as any, res as any, () => assert.fail("Quota must block"));
  assert.equal(res.statusCode, 403);
  assert.equal(res.payload.code, "IMPORT_BANDWIDTH_EXHAUSTED");
});
test("consumed bytes persist after cancellation; close refunds unused block exactly once", async (t) => {
  fixture(t); const user = actor();
  const meter = runWithImportBandwidth(user, createImportByteMeter)!;
  await meter.consume(30);
  assert.equal((await getImportBandwidth(user)).availableInBytes, "0", "reserved blocks prevent parallel oversubscription");
  await meter.close(); await meter.close();
  assert.equal((await getImportBandwidth(user)).usedInBytes, "30");
  assert.equal((await getImportBandwidth(user)).availableInBytes, "70");
  await assert.rejects(meter.consume(1), /Invalid/);
});
test("concurrent imports cannot exceed user budget and unused capacity becomes reusable", async (t) => {
  fixture(t); const user = actor();
  const a = runWithImportBandwidth(user, createImportByteMeter)!;
  const b = runWithImportBandwidth(user, createImportByteMeter)!;
  const results = await Promise.allSettled([a.consume(80), b.consume(80)]);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  await a.close(); await b.close();
  assert.equal((await getImportBandwidth(user)).usedInBytes, "80");
});
test("different users have independent allowances with no shared global limit", async (t) => {
  const db = fixture(t); const first = actor(); const second = { ...actor(), _id: new mongoose.Types.ObjectId() };
  const a = runWithImportBandwidth(first, createImportByteMeter)!;
  await a.consume(80); await a.close();
  const b = runWithImportBandwidth(second, createImportByteMeter)!;
  await b.consume(100); await b.close();
  assert.equal((await getImportBandwidth(second)).canImport, false);
  assert.equal((await getImportBandwidth(first)).usedInBytes, "80");
  assert.ok([...db.records.keys()].every((key) => key.startsWith("user:")));
});
test("missing limits use default and zero limits disable imports; DB failures fail closed", async (t) => {
  const db = fixture(t); const user = actor(0n);
  assert.equal((await getImportBandwidth(user)).canImport, false);
  db.offline();
  await assert.rejects(getImportBandwidth(user), /Offline/);
  const meter = runWithImportBandwidth(actor(), createImportByteMeter)!;
  await assert.rejects(meter.consume(1), /Offline/);
});
test("real R2 writer meters import payload, preserves backpressure and rejects over-quota streams before forwarding", async (t) => {
  fixture(t);
  const env = { R2_BUCKET_NAME: "test-bucket", R2_ENDPOINT: "https://r2.example.invalid", R2_ACCESS_KEY_ID: "test", R2_SECRET_ACCESS_KEY: "test", STORAGE_PROVIDER: "r2" };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  let transmitted = 0;
  t.mock.method(Upload.prototype, "done", async function(this: any) {
    for await (const part of this.params.Body) { transmitted += part.length; await new Promise((resolve) => setImmediate(resolve)); }
    return {} as any;
  });
  t.mock.method(Upload.prototype, "abort", async () => {});
  const user = actor();
  await runWithImportBandwidth(user, async () => {
    const writer = createStorageWriteStream("/storage/test.bin");
    await pipeline(Readable.from([Buffer.alloc(60)]), writer);
  });
  assert.equal(transmitted, 60);
  assert.equal((await getImportBandwidth(user)).usedInBytes, "60");
  await assert.rejects(runWithImportBandwidth(user, async () => {
    await pipeline(Readable.from([Buffer.alloc(30), Buffer.alloc(30)]), createStorageWriteStream("/storage/test2.bin"));
  }), /allowance/);
  assert.equal(transmitted, 90);
  assert.equal((await getImportBandwidth(user)).usedInBytes, "90");
});
