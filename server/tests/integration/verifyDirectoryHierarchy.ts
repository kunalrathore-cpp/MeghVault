import "dotenv/config";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import User from "../../models/user.model.js";
import Directory from "../../models/directory.model.js";
import { updateDirectoryHierarchy } from "../../utils/directoryHierarchy.util.js";
import { buildDirectoryBreadcrumbs } from "../../utils/breadcrumb.util.js";
import { getAncestorDirectoryIds } from "../../utils/authorizeAccess.util.js";

if (!process.argv.includes("--run")) throw new Error("Pass --run to verify hierarchy using isolated temporary folders.");
await mongoose.connect(process.env.MONGO_URI!);
const owners = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const roots = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
const ids: mongoose.Types.ObjectId[] = [];
async function folder(name: string, parent: mongoose.Types.ObjectId | null, owner = owners[0], id?: mongoose.Types.ObjectId) {
  const doc = await Directory.insertOne({ ...(id ? { _id: id } : {}), name, parentDirId: parent, userId: owner, ancestors: [new mongoose.Types.ObjectId()] });
  ids.push(doc._id);
  return doc;
}
const ancestors = async (id: unknown) => (await Directory.findById(id).lean())!.ancestors.map(String);
try {
  for (let index = 0; index < owners.length; index++) {
    await User.create({ _id: owners[index], email: `hierarchy-${owners[index]}@example.com`, rootDirId: roots[index], authProvider: { emailAuth: true } });
    await folder("My Drive", null, owners[index], roots[index]);
    assert.deepEqual(await ancestors(roots[index]), []);
  }
  const a = await folder("Documents", roots[0]);
  const b = await folder("College", a._id);
  const c = await folder("Certificates", b._id);
  const destination = await folder("Projects", roots[0]);
  let deepParent = destination._id;
  for (let depth = 0; depth < 32; depth++) deepParent = (await folder(`Depth ${depth}`, deepParent))._id;
  assert.equal((await buildDirectoryBreadcrumbs(deepParent, roots[0])).length, 34);
  assert.deepEqual(await ancestors(c._id), [roots[0], a._id, b._id].map(String));
  assert.deepEqual((await buildDirectoryBreadcrumbs(c._id, roots[0])).map((entry) => entry.name), ["My Drive", "Documents", "College", "Certificates"]);
  await Directory.updateOne({ _id: a._id }, { $set: { name: "Renamed" } });
  assert.equal((await buildDirectoryBreadcrumbs(c._id, roots[0]))[1].name, "Renamed");
  await assert.rejects(() => Directory.updateOne({ _id: b._id }, { $set: { parentDirId: destination._id } }), /hierarchy service/);
  await assert.rejects(() => updateDirectoryHierarchy({ _id: a._id }, { parentDirId: c._id }), /descendants/);
  await assert.rejects(() => updateDirectoryHierarchy({ _id: a._id }, { parentDirId: roots[1] }), /Destination/);
  await Directory.updateOne({ _id: c._id }, { $set: { isTrashed: true, trashedDirectly: true } });
  await updateDirectoryHierarchy({ _id: b._id }, { parentDirId: destination._id });
  assert.deepEqual(await ancestors(c._id), [roots[0], destination._id, b._id].map(String));
  await updateDirectoryHierarchy({ _id: b._id }, { $set: { parentDirId: roots[0], isTrashed: false } });
  assert.deepEqual(await ancestors(c._id), [roots[0], b._id].map(String));
  const copy = await folder("Copy", destination._id);
  const childCopy = await folder("Copied child", copy._id);
  const left = await folder("Concurrent A", roots[0]);
  const right = await folder("Concurrent B", roots[0]);
  const competing = await Promise.allSettled([
    updateDirectoryHierarchy({ _id: left._id }, { parentDirId: right._id }),
    updateDirectoryHierarchy({ _id: right._id }, { parentDirId: left._id }),
  ]);
  assert.equal(competing.filter((result) => result.status === "fulfilled").length, 1, "Concurrent opposite moves must not create a cycle.");
  assert.deepEqual(await ancestors(childCopy._id), [roots[0], destination._id, copy._id].map(String));
  const shared = await buildDirectoryBreadcrumbs(c._id, roots[1], b._id);
  assert.deepEqual(shared.map((entry) => entry.name), ["College", "Certificates"]);
  assert.deepEqual(await buildDirectoryBreadcrumbs(c._id, roots[1]), []);
  assert.deepEqual(await getAncestorDirectoryIds(c._id), [c._id, b._id, roots[0]].map(String));
  await mongoose.connection.transaction(async (session) => {
    await updateDirectoryHierarchy({ _id: roots[0] }, { parentDirId: roots[1], userId: owners[1], name: "Transferred" }, { session, transferOwnership: true });
  });
  assert.deepEqual(await ancestors(c._id), [roots[1], roots[0], b._id].map(String));
  assert.equal(String((await Directory.findById(c._id))!.userId), String(owners[1]));
  assert.equal((await buildDirectoryBreadcrumbs(c._id, roots[1]))[1].name, "Transferred");
  await assert.rejects(() => mongoose.connection.transaction(async (session) => {
    await updateDirectoryHierarchy({ _id: b._id }, { parentDirId: destination._id }, { session });
    throw new Error("rollback fixture");
  }), /rollback fixture/);
  assert.deepEqual(await ancestors(c._id), [roots[1], roots[0], b._id].map(String));
  console.log("PASS: server-derived creation, rename, move, restore, copied folders, trashed descendants, cycle/tenant guards, scoped breadcrumbs, ownership transfer and transaction rollback.");
} finally {
  await Directory.deleteMany({ _id: { $in: ids } });
  await User.deleteMany({ _id: { $in: owners } });
  await mongoose.disconnect();
}
