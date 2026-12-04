import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import { preferencesWriteLimiter } from "../../../middlewares/preferencesRateLimit.middleware.js";

test("preference writes share a MongoDB account counter across sessions and return Retry-After", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000 });
  const originalDb = mongoose.connection.db;
  const counts = new Map<string, number>();
  Reflect.set(mongoose.connection, "db", { collection(name: string) {
    assert.equal(name, "preference_rate_limits");
    return { async findOneAndUpdate(filter, update, options) {
      assert.equal(options.upsert, true);
      assert.ok(update.$setOnInsert.expiresAt instanceof Date);
      const count = (counts.get(filter._id) ?? 0) + 1;
      counts.set(filter._id, count);
      return { _id: filter._id, count };
    } };
  } });
  const headers: Record<string, string> = {};
  let status = 200;
  let response: any;
  let allowed = 0;
  const res = {
    set: (key, value) => { if (typeof key === "string") headers[key] = value; else Object.assign(headers, key); return res; },
    status: (value) => { status = value; return res; }, json: (value) => { response = value; return res; },
  };
  try {
    for (let index = 0; index < 31; index++) await preferencesWriteLimiter({ foundUser: { _id: "account-one" }, signedCookies: { sid: `session-${index}` } } as any, res as any, (error) => { if (error) throw error; allowed++; });
    assert.equal(allowed, 30);
    assert.equal(status, 429);
    assert.ok(Number(headers["Retry-After"]) > 0);
    assert.equal(response.retryAfter, Number(headers["Retry-After"]));
    await preferencesWriteLimiter({ foundUser: { _id: "account-two" } } as any, res as any, (error) => { if (error) throw error; allowed++; });
    assert.equal(allowed, 31, "A different account has its own limit");
  } finally { Reflect.set(mongoose.connection, "db", originalDb); }
});
