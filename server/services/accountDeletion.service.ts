import mongoose from "mongoose";
import User from "../models/user.model.js";
import { deleteResourceActivities } from "../utils/deleteResourceActivities.util.js";
import { deleteObject } from "./objectStorage.service.js";
import { deletePhysicalFile } from "../utils/storagePath.util.js";
import type { ClientSession } from "mongoose";

/** Serialize membership changes and account deletions, including last-admin checks. */
export async function lockAdminMembership(session: ClientSession) {
  await mongoose.connection.db!.collection<{ _id: string; revision: number }>("security_state")
    .updateOne({ _id: "admin-membership" }, { $inc: { revision: 1 } }, { upsert: true, session });
}

/** Commit metadata and durable object-deletion jobs together; never delete bytes first. */
export async function deleteAccountAtomically(userId: mongoose.Types.ObjectId, forbidAdmin = false) {
  const db = mongoose.connection.db!;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await lockAdminMembership(session);
      const user = await User.findById(userId).session(session).lean();
      if (!user) throw new Error("Account not found");
      if (user.role === "Admin" && (forbidAdmin || await User.countDocuments({ role: "Admin" }).session(session) <= 1)) {
        throw Object.assign(new Error("Cannot delete this administrator account"), { status: 403 });
      }
      const files = await db.collection("files").find({ userId }, { session }).toArray();
      await db.collection("file_thumbnails").updateMany({ _id: { $in: files.map(file => file._id) } }, { $set: { checkAt: new Date(0) } }, { session });
      const dirs = await db.collection("directories").find({ userId }, { session }).toArray();
      const jobs = files.map((file) => ({ key: file.storageKey || null, fileId: file._id, extension: file.extension || "", createdAt: new Date() }));
      if (/^r2:profile\/[a-f\d]{24}\.webp$/i.test(user.profile || "")) jobs.push({ key: user.profile!.slice(3), fileId: null, extension: "", createdAt: new Date() });
      if (jobs.length) await db.collection("storage_deletion_jobs").insertMany(jobs, { session });
      await deleteResourceActivities({ fileIds: files.map((f) => f._id), directoryIds: dirs.map((d) => d._id), session });
      for (const name of ["sessions", "files", "directories", "activities", "starreds", "storage_reservations"]) await db.collection(name).deleteMany({ userId }, { session });
      await db.collection("shares").deleteMany({ ownerId: userId }, { session });
      await db.collection("otps").deleteMany({ email: user.email }, { session });
      await db.collection("shares").updateMany({}, { $pull: { collaborators: { userId } } } as any, { session });
      await db.collection("upload_sessions").updateMany({ $or: [{ ownerId: userId }, { actorId: userId }] }, { $set: { expiresAt: new Date(0) } }, { session });
      await User.deleteOne({ _id: userId }, { session });
    });
  } finally { await session.endSession(); }
}

export async function cleanAccountDeletionJobs(signal?: AbortSignal) {
  const jobs = mongoose.connection.db!.collection("storage_deletion_jobs");
  for await (const job of jobs.find({}).limit(100)) {
    signal?.throwIfAborted();
    if (job.key) await deleteObject(job.key, { background: true, signal });
    else await deletePhysicalFile(job.fileId, job.extension);
    await jobs.deleteOne({ _id: job._id });
  }
}
