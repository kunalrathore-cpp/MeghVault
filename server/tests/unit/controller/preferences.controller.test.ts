import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import { updatePreferences } from "../../../controller/preferences.controller.js";
import { DEFAULT_PREFERENCES } from "../../../validators/preferences.validator.js";

test("preference writes are authenticated-user scoped atomic patches with no-op filtering", async (t) => {
  const userId = new mongoose.Types.ObjectId();
  let received: any;
  const unchanged = { _id: userId, preferences: { ...DEFAULT_PREFERENCES, displayMode: "dark" } };
  t.mock.method(User.collection, "findOneAndUpdate", async (filter, update, options) => { received = { filter, update, options }; return null; });
  t.mock.method(User.collection, "findOne", async (filter) => { assert.equal(filter._id, userId); return unchanged; });
  let response: any;
  const res = { set: () => res, json: (value) => { response = value; } };
  await updatePreferences({ foundUser: { _id: userId }, body: { displayMode: "dark" } } as any, res as any, (error) => { throw error; });
  assert.equal(received.filter._id, userId);
  assert.deepEqual(received.filter.$or, [{ "preferences.displayMode": { $ne: "dark" } }]);
  assert.equal(received.update.$set["preferences.displayMode"], "dark");
  assert.equal(received.update.$set.preferences, undefined, "Never replace other devices' preference fields");
  assert.deepEqual(Object.keys(received.update.$set).sort(), ["preferences.displayMode", "updatedAt"]);
  assert.deepEqual(response, { preferences: unchanged.preferences });
});
