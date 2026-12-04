import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import Activity from "../../../models/activity.model.js";
import { deleteAccountAtomically } from "../../../services/accountDeletion.service.js";
test("account deletion fails before metadata removal if durable jobs cannot be saved", async () => {
  const db = mongoose.connection.db, start = mongoose.startSession, find = User.findById, remove = User.deleteOne, activities = Activity.deleteMany;
  const id = new mongoose.Types.ObjectId();
  const steps: string[] = [];
  let fail = true;
  const session: any = { withTransaction: async (run) => { steps.push("transaction"); await run(); }, endSession: async () => {} };
  mongoose.startSession = (async () => session) as any;
  User.findById = (() => ({ session: () => ({ lean: async () => ({ role: "User", email: "test@example.com" }) }) })) as any;
  User.deleteOne = (async () => { steps.push("delete-user"); }) as any;
  Activity.deleteMany = (async () => {}) as any;
  Reflect.set(mongoose.connection, "db", { collection: (name) => ({
    updateOne: async (_filter, _update, options) => { assert.equal(options.session, session); },
    updateMany: async () => {}, deleteMany: async () => {},
    find: () => ({ toArray: async () => name === "files" ? [{ _id: id, storageKey: "storage/test.txt" }] : [] }),
    insertMany: async (_jobs, options) => { assert.equal(options.session, session); steps.push("queue"); if (fail) throw new Error("queue unavailable"); },
  }) });
  try {
    await assert.rejects(deleteAccountAtomically(id), /queue unavailable/);
    assert.ok(!steps.includes("delete-user"));
    fail = false; steps.length = 0;
    await deleteAccountAtomically(id);
    assert.deepEqual(steps, ["transaction", "queue", "delete-user"]);
  } finally { mongoose.startSession = start; User.findById = find; User.deleteOne = remove; Activity.deleteMany = activities; Reflect.set(mongoose.connection, "db", db); }
});
