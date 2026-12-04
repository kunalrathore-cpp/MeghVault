import mongoose, { type ClientSession, type Schema } from "mongoose";
import { refreshDirectorySizes } from "./directorySize.util.js";

const oid = (value: unknown) => new mongoose.Types.ObjectId(String(value));
const db = () => mongoose.connection.db!;

async function lockOwners(ids: unknown[], session: ClientSession) {
  for (const id of [...new Set(ids.map(String))].sort()) {
    const result = await db().collection("users").updateOne({ _id: oid(id) }, { $inc: { __v: 1 } }, { session });
    if (!result.matchedCount) throw new Error("Directory owner does not exist.");
  }
}

/** parentDirId is canonical; ancestors excludes the current directory. */
export async function updateDirectoryHierarchy(filter: { _id: unknown }, update: any, options: { session?: ClientSession; transferOwnership?: boolean } = {}) {
  const run = async (session: ClientSession) => {
    const directories = db().collection("directories");
    let current = await directories.findOne({ _id: oid(filter._id) }, { session });
    if (!current) throw new Error("Directory not found.");
    const changes = update.$set || update;
    const ownerId = changes.userId || current.userId;
    if (!current.parentDirId && !options.transferOwnership) throw new Error("Account root folders cannot be moved.");
    if (String(ownerId) !== String(current.userId) && !options.transferOwnership) throw new Error("Cross-account directory moves are not allowed.");
    await lockOwners([current.userId, ownerId], session);
    current = (await directories.findOne({ _id: current._id }, { session }))!;
    if (!Array.isArray(current.ancestors)) throw new Error("Source hierarchy is unavailable.");
    const parentId = changes.parentDirId === undefined ? current.parentDirId : changes.parentDirId;
    if (!parentId) throw new Error("Existing directories cannot become account roots.");
    const parent = await directories.findOne({ _id: oid(parentId), userId: oid(ownerId), isTrashed: { $ne: true } }, { session });
    if (!parent || !Array.isArray(parent.ancestors)) throw new Error("Destination hierarchy is unavailable.");
    if (String(parent._id) === String(current._id) || parent.ancestors.some((id) => String(id) === String(current!._id))) throw new Error("Cannot move a folder into itself or its descendants.");
    const prefix = [...parent.ancestors, parent._id];
    const allowed = ["name", "isTrashed", "trashedAt", "trashedDirectly", "originalParentDirId"];
    const fields = Object.fromEntries(Object.entries(changes).filter(([key]) => allowed.includes(key)));
    await directories.updateOne({ _id: current._id }, { $set: { ...fields, parentDirId: parent._id, userId: oid(ownerId), ancestors: prefix, updatedAt: new Date() } }, { session });
    // One indexed subtree update includes independently trashed descendants too.
    await directories.updateMany({ ancestors: current._id, userId: current.userId }, [{ $set: {
      ancestors: { $concatArrays: [{ $literal: [...prefix, current._id] }, { $slice: ["$ancestors", { $add: [{ $indexOfArray: ["$ancestors", current._id] }, 1] }, { $size: "$ancestors" }] }] },
      userId: { $literal: oid(ownerId) }, updatedAt: "$$NOW",
    } }], { session });
    await refreshDirectorySizes(current.parentDirId, session);
    await refreshDirectorySizes(parent._id, session);
  };
  if (options.session) { await run(options.session); return; }
  await mongoose.connection.transaction(run);
}

/** All creation APIs (including imports and recursive copies) derive paths server-side. */
export function attachHierarchyHooks(schema: Schema) {
  schema.pre("save", async function () {
    const doc = this as any;
    if (!doc.isNew) {
      if (["parentDirId", "userId", "ancestors"].some((key) => doc.isModified(key))) throw new Error("Use the transactional hierarchy service to move directories.");
      return;
    }
    let session = doc.$session();
    if (!session?.inTransaction()) {
      session = await mongoose.startSession();
      session.startTransaction();
      doc.$session(session);
      doc.$locals.hierarchySession = session;
    }
    try {
      await lockOwners([doc.userId], session);
      if (!doc.parentDirId) { doc.ancestors = []; return; }
      const parent = await db().collection("directories").findOne({ _id: oid(doc.parentDirId), userId: oid(doc.userId), isTrashed: { $ne: true } }, { session });
      if (!parent || !Array.isArray(parent.ancestors)) throw new Error("Parent hierarchy is unavailable or belongs to another account.");
      doc.ancestors = [...parent.ancestors, parent._id];
    } catch (error) { await finishCreation(doc, error); throw error; }
  });
  for (const operation of ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace"] as const) {
    schema.pre(operation, function () {
      const update: any = this.getUpdate();
      if (Array.isArray(update) || operation.includes("Replace") || operation === "replaceOne") throw new Error("Directory replacement/pipeline updates must use the hierarchy service.");
      for (const values of [update, ...Object.entries(update || {}).filter(([key]) => key.startsWith("$")).map(([, value]) => value)]) {
        if (values && Object.keys(values).some((key) => ["parentDirId", "ancestors", "userId"].includes(key.split(".")[0]))) throw new Error("Use the transactional hierarchy service to change directory ancestry.");
      }
      if (Object.values(update?.$rename || {}).some((value) => ["parentDirId", "ancestors", "userId"].includes(String(value).split(".")[0]))) throw new Error("Cannot rename fields into hierarchy fields.");
    });
  }
  schema.pre("insertMany", function () { throw new Error("Create directories with create/save so ancestry is maintained."); });
  schema.pre("bulkWrite", function () { throw new Error("Use the hierarchy service for bulk directory writes."); });
}

async function finishCreation(doc: any, error?: unknown) {
  const session = doc.$locals.hierarchySession as ClientSession | undefined;
  if (!session) return;
  delete doc.$locals.hierarchySession;
  try { if (session.inTransaction()) { if (error) await session.abortTransaction(); else await session.commitTransaction(); } }
  finally { doc.$session(null); await session.endSession(); }
}

/** Register after the size hooks so path, folder and size changes commit together. */
export function attachHierarchyCommitHooks(schema: Schema) {
  schema.post("save", async function (doc) { await finishCreation(doc); });
  schema.post("save", async function (error: Error, doc: any, next: (error?: Error) => void) { await finishCreation(doc, error); next(error); });
}
