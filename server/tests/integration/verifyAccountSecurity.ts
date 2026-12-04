import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { deleteAccountAtomically } from "../../services/accountDeletion.service.js";
import { createUserSession } from "../../services/session.service.js";
if (!process.argv.includes("--run")) throw new Error("Pass --run to create and remove an isolated audit database.");
const database = `meghvault_audit_${randomUUID().replaceAll("-", "")}`;
if (!process.env.SECURITY_AUDIT_MONGO_URI) throw new Error("Set SECURITY_AUDIT_MONGO_URI to a dedicated test MongoDB credential allowed to create/drop an isolated audit database. Production credentials are not used.");
await mongoose.connect(process.env.SECURITY_AUDIT_MONGO_URI, { dbName: database, serverSelectionTimeoutMS: 10000 });
const db = mongoose.connection.db!;
try {
  const id = new mongoose.Types.ObjectId(), root = new mongoose.Types.ObjectId();
  await db.collection("users").insertOne({ _id: id, email: "audit@example.com", role: "Admin", __v: 0 });
  await db.collection("directories").insertOne({ _id: root, userId: id });
  await db.collection("files").insertOne({ userId: id, name: "test.txt", storageKey: "storage/audit.txt" });
  await db.collection<{ _id: string; revision: number }>("security_state").insertOne({ _id: "admin-membership", revision: 0 });
  await db.createCollection("storage_deletion_jobs");
  await assert.rejects(deleteAccountAtomically(id), /administrator/);
  assert.equal(await db.collection("files").countDocuments({ userId: id }), 1);
  assert.equal(await db.collection("storage_deletion_jobs").countDocuments(), 0);
  await db.collection("users").insertOne({ email: "second@example.com", role: "Admin" });
  const req: any = { get: () => "audit", ip: "127.0.0.1", socket: { remoteAddress: "127.0.0.1" } };
  const res: any = { cookie() {} };
  await Promise.all(Array.from({ length: 6 }, () => createUserSession(id, res, req, "email")));
  assert.equal(await db.collection("sessions").countDocuments({ userId: id }), 2);
  await deleteAccountAtomically(id);
  assert.equal(await db.collection("users").countDocuments({ _id: id }), 0);
  assert.equal(await db.collection("files").countDocuments({ userId: id }), 0);
  assert.equal(await db.collection("sessions").countDocuments({ userId: id }), 0);
  assert.equal(await db.collection("storage_deletion_jobs").countDocuments({ key: "storage/audit.txt" }), 1);
  console.log("Last-admin rollback, concurrent session cap, transactional account deletion and durable storage jobs passed.");
} finally {
  if (db.databaseName !== database || !/^meghvault_audit_[a-f\d]{32}$/.test(database)) throw new Error("Unsafe cleanup target");
  await db.dropDatabase();
  await mongoose.disconnect();
}
