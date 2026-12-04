import mongoose, { type ClientSession, type Schema } from "mongoose";
import { toByteBigInt } from "./byteSize.util.js";

type ResourceKind = "file" | "directory";
type Id = mongoose.Types.ObjectId;
const MAX_MONGO_LONG = BigInt("9223372036854775807");

/** Rebuild one folder from immediate children in MongoDB, then walk its ancestors. */
export async function refreshDirectorySizes(startId: Id | string | null | undefined, session?: ClientSession | null) {
  if (!startId) return;
  const db = mongoose.connection.db;
  if (!db) throw new Error("The database connection is not ready.");
  const directories = db.collection("directories");
  const files = db.collection("files");
  const visited = new Set<string>();
  let id: Id | string | null = startId;

  while (id) {
    const key = id.toString();
    if (visited.has(key)) throw new Error("Directory hierarchy contains a cycle.");
    visited.add(key);
    const objectId = typeof id === "string" ? new mongoose.Types.ObjectId(id) : id;

    // Compare-and-swap protects newer totals from an older concurrent refresh.
    for (let attempt = 0; attempt < 8; attempt++) {
      const folder = await directories.findOne(
        { _id: objectId },
        { projection: { parentDirId: 1, isTrashed: 1, size: 1 }, session: session ?? undefined },
      );
      if (!folder) return;

      // Retained trash still occupies physical storage. Only permanent deletion frees bytes.
      const childFilter = { parentDirId: objectId };
      const fileTotals = await files.aggregate<{ _id: null; total: unknown }>([
        { $match: childFilter },
        { $group: { _id: null, total: { $sum: { $ifNull: ["$size", { $toLong: 0 }] } } } },
      ], { session: session ?? undefined }).next();
      const directoryTotals = await directories.aggregate<{ _id: null; total: unknown }>([
        { $match: childFilter },
        { $group: { _id: null, total: { $sum: { $ifNull: ["$size", { $toLong: 0 }] } } } },
      ], { session: session ?? undefined }).next();
      const fileBytes = toByteBigInt(fileTotals?.total ?? 0);
      const directoryBytes = toByteBigInt(directoryTotals?.total ?? 0);
      if (fileBytes === null || directoryBytes === null) {
        throw new Error("Folder byte total is invalid or exceeds MongoDB Long range.");
      }
      const total = fileBytes + directoryBytes;
      if (total > MAX_MONGO_LONG) throw new Error("Folder byte total exceeds MongoDB Long range.");
      if (toByteBigInt(folder.size ?? 0) === total) {
        id = folder.parentDirId ?? null;
        break;
      }

      const oldSize = Object.hasOwn(folder, "size") ? { size: folder.size } : { size: { $exists: false } };
      const result = await directories.updateOne(
        { _id: objectId, ...oldSize },
        [{ $set: { size: { $toLong: { $literal: total } } } }],
        { session: session ?? undefined },
      );
      if (result.matchedCount) {
        id = folder.parentDirId ?? null;
        break;
      }
      if (attempt === 7) throw new Error(`Could not reconcile folder size for ${key}.`);
    }
  }
}

/** Covers model saves, single and bulk updates, moves, trash and deletion. */
export function attachDirectorySizeHooks(schema: Schema, kind: ResourceKind) {
  schema.post("save", async function (document: { _id: Id; parentDirId?: Id | null }) {
    await refreshDirectorySizes(kind === "directory" ? document._id : document.parentDirId, (document as any).$session?.());
  });

  const operations = ["updateOne", "updateMany", "findOneAndUpdate", "deleteOne", "deleteMany", "findOneAndDelete"] as const;
  for (const operation of operations) {
    schema.pre(operation, { query: true, document: false }, async function () {
      const query = this as any;
      query.__sizeAffected = [];
      const update = query.getUpdate?.();
      if (!operation.includes("delete") && update && !Array.isArray(update)) {
        const changes = { ...update, ...update.$set, ...update.$unset, ...update.$inc };
        if (!["parentDirId", "size", "isTrashed", "trashedDirectly"].some((field) => field in changes)) return;
      }
      const model = query.model;
      const filter = query.getFilter();
      const parentQuery = model.distinct("parentDirId", filter);
      const session = query.getOptions?.().session;
      if (session) parentQuery.session(session);
      const parents: Id[] = await parentQuery;
      const nextParent = update?.$set?.parentDirId ?? update?.parentDirId;
      query.__sizeAffected = [...parents, ...(nextParent ? [nextParent] : [])];
    });
    schema.post(operation, { query: true, document: false }, async function () {
      const affected: Array<Id | string | null> = (this as any).__sizeAffected ?? [];
      for (const id of new Set(affected.filter((value) => value != null).map((value) => value!.toString()))) {
        await refreshDirectorySizes(id, (this as any).getOptions?.().session);
      }
    });
  }
}
