import mongoose from "mongoose";

/** Parent-first backfill. Orphaned/cyclic trees fail rather than receiving guessed paths. */
export async function backfillDirectoryAncestors() {
  const db = mongoose.connection.db!;
  const directories = db.collection("directories");
  for await (const root of directories.find({ parentDirId: null }, { projection: { userId: 1 } })) {
    await mongoose.connection.transaction(async (session) => {
      const owner = await db.collection("users").updateOne({ _id: root.userId }, { $inc: { __v: 1 } }, { session });
      if (!owner.matchedCount) throw new Error(`Root folder owner is missing: ${root._id}`);
      await directories.updateOne({ _id: root._id }, { $set: { ancestors: [] } }, { session });
      const queue = [{ id: root._id, path: [root._id] }];
      for (let index = 0; index < queue.length; index++) {
        const parent = queue[index];
        for await (const child of directories.find({ parentDirId: parent.id }, { projection: { userId: 1 }, session })) {
          if (String(child.userId) !== String(root.userId)) throw new Error(`Cross-owner folder hierarchy: ${child._id}`);
          await directories.updateOne({ _id: child._id }, { $set: { ancestors: parent.path } }, { session });
          queue.push({ id: child._id, path: [...parent.path, child._id] });
        }
      }
    });
  }
  if (await directories.countDocuments({ ancestors: { $exists: false } })) throw new Error("Orphaned or cyclic folders need repair before ancestry migration can finish.");
}
