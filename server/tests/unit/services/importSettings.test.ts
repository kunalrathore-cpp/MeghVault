import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import mongoose from "mongoose";
import { importSettingsPatchSchema } from "../../../validators/importSettings.validator.js";
import { initializeImportSettings, readImportSettings, publicImportAvailability, updateImportSettings, ImportSettingsConflict } from "../../../services/importSettings.service.js";
import { requireImportsEnabled } from "../../../middlewares/importAvailability.middleware.js";
import { importSettingsWriteLimiter } from "../../../middlewares/importSettingsRateLimit.middleware.js";

const initial = () => ({ _id: "cloud-imports", enabled: true, providers: { "google-drive": true, "google-photos": true, github: true }, message: "", revision: 3, updatedAt: new Date(), updatedBy: null });
function database(t: TestContext, collections: Record<string, unknown>) {
  const original = Object.getOwnPropertyDescriptor(mongoose.connection, "db");
  const env = process.env.IMPORTS_ENABLED;
  delete process.env.IMPORTS_ENABLED;
  const fakeDatabase = { collection: (name: string) => {
    if (!collections[name]) throw new Error(`Unexpected collection: ${name}`);
    return collections[name];
  } };
  Object.defineProperty(mongoose.connection, "db", { configurable: true, writable: true, value: fakeDatabase });
  t.after(() => { if (original) Object.defineProperty(mongoose.connection, "db", original); else Reflect.deleteProperty(mongoose.connection, "db"); if (env === undefined) delete process.env.IMPORTS_ENABLED; else process.env.IMPORTS_ENABLED = env; });
}
function response() {
  return { statusCode: 200, body: undefined as any, headers: {} as Record<string, string>,
    set(key: string | object, value?: string) { if (typeof key === "object") Object.assign(this.headers, key); else this.headers[key] = value!; return this; },
    status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.body = body; return this; },
  };
}

test("strict updates reject unknown providers, coerced booleans, absent revision, empty patches and overlong messages", () => {
  for (const value of [{ revision: 0 }, { enabled: false }, { revision: 0, enabled: "false" }, { revision: 0, providers: { dropbox: true } }, { revision: 0, message: "x".repeat(201) }, { revision: 0, updatedBy: "attacker" }, { revision: -1, enabled: false }]) assert.equal(importSettingsPatchSchema.safeParse(value).success, false);
  assert.deepEqual(importSettingsPatchSchema.parse({ revision: 0, message: "  Maintenance  ", providers: { github: false } }), { revision: 0, message: "Maintenance", providers: { github: false } });
});

test("master disable masks providers without overwriting individual saved preferences", (t) => {
  database(t, {});
  const settings = initial(); settings.providers.github = false;
  settings.enabled = false;
  assert.deepEqual(publicImportAvailability(settings).providers, { "google-drive": false, "google-photos": false, github: false });
  settings.enabled = true;
  assert.equal(publicImportAvailability(settings).providers["google-drive"], true);
  assert.equal(publicImportAvailability(settings).providers.github, false);
  process.env.IMPORTS_ENABLED = "false";
  assert.equal(publicImportAvailability(settings).enabled, false);
});

test("admission applies each provider rule, blocks on missing or invalid config, and never caches stale settings", async (t) => {
  let record: any = initial(); let reads = 0;
  database(t, { application_settings: { findOne: async () => { reads++; return record; } } });
  for (const provider of ["google-drive", "google-photos", "github"] as const) {
    let admitted = false; let res = response();
    await requireImportsEnabled(provider)({} as any, res as any, () => { admitted = true; });
    assert.equal(admitted, true);
    record.providers[provider] = false; res = response(); admitted = false;
    await requireImportsEnabled(provider)({} as any, res as any, () => { admitted = true; });
    assert.equal(admitted, false); assert.equal(res.statusCode, 503); assert.equal(res.body.code, "IMPORTS_DISABLED");
    record.providers[provider] = true;
  }
  assert.equal(reads, 6);
  for (const invalid of [null, { ...initial(), enabled: "yes" }, { ...initial(), providers: { github: true } }]) {
    record = invalid; const res = response();
    await requireImportsEnabled("github")({} as any, res as any, () => assert.fail("Invalid configuration must not admit"));
    assert.equal(res.statusCode, 503); assert.equal(res.body.code, "IMPORTS_UNAVAILABLE");
  }
});

test("emergency override blocks admission without a database read; unavailable database fails closed", async (t) => {
  database(t, { application_settings: { findOne: async () => { throw new Error("Offline"); } } });
  process.env.IMPORTS_ENABLED = "false";
  let res = response();
  await requireImportsEnabled("google-drive")({} as any, res as any, () => assert.fail("Emergency switch must block"));
  assert.equal(res.body.code, "IMPORTS_DISABLED");
  delete process.env.IMPORTS_ENABLED; res = response();
  await requireImportsEnabled("google-drive")({} as any, res as any, () => assert.fail("DB outage must block"));
  assert.equal(res.body.code, "IMPORTS_UNAVAILABLE");
});

test("initialization only inserts defaults, preserving existing admin choices", async (t) => {
  let update: any;
  const indexes = { createIndex: async () => "index" };
  database(t, { application_settings: { updateOne: async (filter, fields, options) => { assert.deepEqual(filter, { _id: "cloud-imports" }); assert.equal(options.upsert, true); update = fields; } }, import_settings_audit: indexes, import_settings_rate_limits: indexes });
  await initializeImportSettings();
  assert.deepEqual(Object.keys(update), ["$setOnInsert"]);
  assert.equal(update.$setOnInsert.enabled, true);
});

test("settings change and audit share a transaction, increment revision and preserve untouched provider state", async (t) => {
  const current = initial(); current.providers["google-photos"] = false;
  const actorId = new mongoose.Types.ObjectId(); const calls: any[] = [];
  const session = { withTransaction: async (fn, options) => { assert.deepEqual(options.writeConcern, { w: "majority" }); return fn(); }, endSession: async () => {} };
  t.mock.method(mongoose, "startSession", async () => session as any);
  database(t, {
    application_settings: { findOne: async (_filter, options) => { assert.equal(options.session, session); return current; }, findOneAndUpdate: async (filter, update, options) => { calls.push({ filter, update, options }); return { ...current, ...update.$set, revision: 4 }; } },
    import_settings_audit: { insertOne: async (entry, options) => { calls.push({ entry, options }); } },
  });
  const updated = await updateImportSettings(actorId, { revision: 3, providers: { github: false } });
  assert.equal(updated!.revision, 4);
  assert.deepEqual(calls[0].filter, { _id: "cloud-imports", revision: 3 });
  assert.equal(calls[0].options.session, session); assert.equal(calls[1].options.session, session);
  assert.equal(calls[1].entry.actorId, actorId); assert.equal(calls[1].entry.revision, 4);
  assert.deepEqual(calls[1].entry.after.providers, { "google-drive": true, "google-photos": false, github: false });
  assert.equal(calls[1].entry.before.providers.github, true);
});

test("stale admin revisions and audit failures cannot return a successful save", async (t) => {
  const session = { withTransaction: async (fn) => fn(), endSession: async () => {} };
  t.mock.method(mongoose, "startSession", async () => session as any);
  let writes = 0;
  database(t, { application_settings: { findOne: async () => initial(), findOneAndUpdate: async () => { writes++; return { ...initial(), revision: 4 }; } }, import_settings_audit: { insertOne: async () => { throw new Error("Audit failed"); } } });
  const actor = new mongoose.Types.ObjectId();
  await assert.rejects(updateImportSettings(actor, { revision: 2, enabled: false }), ImportSettingsConflict);
  assert.equal(writes, 0);
  await assert.rejects(updateImportSettings(actor, { revision: 3, enabled: false }), /Audit failed/);
});

test("unchanged saves do not bump revision or write audit entries", async (t) => {
  t.mock.method(mongoose, "startSession", async () => ({ withTransaction: async (fn) => fn(), endSession: async () => {} }) as any);
  database(t, { application_settings: { findOne: async () => initial() } });
  assert.equal((await updateImportSettings(new mongoose.Types.ObjectId(), { revision: 3, enabled: true }))!.revision, 3);
  assert.equal((await readImportSettings()).revision, 3);
});

test("admin write limiter uses account-scoped shared counters and enforces ten writes per minute", async (t) => {
  let count = 0; let lastKey = "";
  database(t, { import_settings_rate_limits: { findOneAndUpdate: async (filter) => { lastKey = filter._id; return { count: ++count }; } } });
  for (let i = 1; i <= 11; i++) {
    const res = response(); let admitted = false;
    await importSettingsWriteLimiter({ foundUser: { _id: "admin-id" } } as any, res as any, () => { admitted = true; });
    assert.equal(admitted, i <= 10);
    if (i === 11) { assert.equal(res.statusCode, 429); assert.ok(Number(res.headers["Retry-After"]) >= 1); }
  }
  assert.match(lastKey, /^admin-id:\d+$/);
});
