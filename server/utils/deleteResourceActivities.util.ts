import type { ClientSession, Types } from "mongoose";
import Activity from "../models/activity.model.js";

const RESOURCE_ID_BATCH_SIZE = 500;

/** Remove feed entries from every user for resources that are being permanently deleted. */
export async function deleteResourceActivities({
  fileIds = [],
  directoryIds = [],
  session,
}: {
  fileIds?: readonly Types.ObjectId[];
  directoryIds?: readonly Types.ObjectId[];
  session?: ClientSession;
}): Promise<void> {
  const batchCount = Math.max(
    Math.ceil(fileIds.length / RESOURCE_ID_BATCH_SIZE),
    Math.ceil(directoryIds.length / RESOURCE_ID_BATCH_SIZE),
  );

  for (let batchIndex = 0; batchIndex < batchCount; batchIndex += 1) {
    const clauses = [];
    const fileBatch = fileIds.slice(
      batchIndex * RESOURCE_ID_BATCH_SIZE,
      (batchIndex + 1) * RESOURCE_ID_BATCH_SIZE,
    );
    const directoryBatch = directoryIds.slice(
      batchIndex * RESOURCE_ID_BATCH_SIZE,
      (batchIndex + 1) * RESOURCE_ID_BATCH_SIZE,
    );

    if (fileBatch.length) clauses.push({ resourceType: "file", resourceId: { $in: fileBatch } });
    if (directoryBatch.length) clauses.push({ resourceType: "directory", resourceId: { $in: directoryBatch } });

    await Activity.deleteMany({ $or: clauses }, session ? { session } : {});
  }
}
