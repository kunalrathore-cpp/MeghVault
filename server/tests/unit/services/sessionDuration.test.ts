import assert from "node:assert/strict";
import { test } from "node:test";
import mongoose from "mongoose";
import User from "../../../models/user.model.js";
import Session from "../../../models/session.model.js";
import { createUserSession } from "../../../services/session.service.js";

test("new login persists 31-day expiry with matching signed cookie and database retention", async () => {
  const original = { start: mongoose.startSession, lock: User.updateOne, count: Session.countDocuments, create: Session.create };
  let saved: any, cookie: any;
  mongoose.startSession = (async () => ({ withTransaction: async (callback: any) => callback(), endSession: async () => {} })) as any;
  User.updateOne = (async () => ({ matchedCount: 1 })) as any;
  Session.countDocuments = (() => ({ session: async () => 0 })) as any;
  Session.create = (async ([record]: any[]) => { saved = record; return [{ ...record, id: "123456789012345678901234" }]; }) as any;
  try {
    await createUserSession(new mongoose.Types.ObjectId(), { cookie: (_name: any, _value: any, options: any) => { cookie = options; } } as any,
      { get: () => "Test", ip: "127.0.0.1", socket: {} } as any, "google");
    const duration = 31 * 86400 * 1000;
    assert.equal(saved.expiresAt.getTime() - saved.lastActiveAt.getTime(), duration);
    assert.equal(cookie.maxAge, duration);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.signed, true);
    assert.ok(Session.schema.indexes().some(([key, options]) => key.createdAt === 1 && options.expireAfterSeconds === duration / 1000));
  } finally {
    mongoose.startSession = original.start; User.updateOne = original.lock;
    Session.countDocuments = original.count; Session.create = original.create;
  }
});
