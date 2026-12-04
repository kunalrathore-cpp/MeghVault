import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import { cleanExpiredUploads } from "../../../services/directUpload.service.js";

test("the first storage failure stops the batch and retains records for recovery", async () => {
  const originalDb = mongoose.connection.db;
  const originalExists = User.exists;
  const removed: string[] = [];
  const attempted: string[] = [];
  const queue = [{ _id: "r2:profile/first.webp", key: "profile/first.webp", provider: "r2" }, { _id: "r2:profile/second.webp", key: "profile/second.webp", provider: "r2" }];
  const collections: string[] = [];
  Reflect.set(mongoose.connection, "db", { collection(name: string) {
    collections.push(name);
    return {
      find(filter: { provider?: string; storageProvider?: string }) {
        assert.equal(name === "upload_sessions" ? filter.storageProvider : filter.provider, "r2", "Only active-provider cleanup entries may be processed");
        return { limit() { return (async function* () { if (name === "profile_cleanup") yield* queue; })(); } };
      },
      async deleteOne(filter: { _id: string }) { removed.push(filter._id); },
    };
  } });
  User.exists = (async () => null) as any;
  try {
    await assert.rejects(cleanExpiredUploads({ removeObject: async (key) => {
      attempted.push(key);
      throw Object.assign(new Error("DNS unavailable"), { code: "EAI_AGAIN" });
    } }), { code: "EAI_AGAIN" });
    assert.deepEqual(attempted, [queue[0].key]);
    assert.deepEqual(removed, []);
    assert.deepEqual(collections, ["profile_cleanup"]);
    await cleanExpiredUploads({ removeObject: async () => {} });
    assert.deepEqual(removed, queue.map((entry) => entry._id));
  } finally {
    Reflect.set(mongoose.connection, "db", originalDb);
    User.exists = originalExists;
  }
});
