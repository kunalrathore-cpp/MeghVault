import { safeLogError } from "../utils/safeLogError.util.js";
import mongoose from "mongoose";
import Starred from "../models/starred.model.js";
import type { UserRecord } from "../types/records.js";
import File from "../models/file.model.js";
import Directory from "../models/directory.model.js";
import { authorizeAccess } from "../utils/authorizeAccess.util.js";
import { toApiByteSize } from "../utils/byteSize.util.js";
import { logActivity } from "../utils/logActivity.util.js";
import { formatDocument } from "../utils/formatDocumentId.util.js";

type StarredResource = {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId | UserRecord | null;
};

const authorizationBatchSize = 16;

function getOwnerId(userId: StarredResource["userId"]): string {
  if (!userId) return "";
  return "email" in userId ? userId._id.toString() : userId.toString();
}

async function filterReadableResources<T extends StarredResource>(
  resources: T[],
  resourceType: "file" | "directory",
  user: UserRecord,
  options: { ticket?: string },
): Promise<T[]> {
  const readableIds = new Set<string>();
  const resourcesToCheck: T[] = [];
  const userId = user._id.toString();

  for (const resource of resources) {
    const id = resource._id.toString();
    if (user.role === "Admin" || getOwnerId(resource.userId) === userId) {
      readableIds.add(id);
    } else {
      resourcesToCheck.push(resource);
    }
  }

  // Bound concurrent authorization work so a large Starred list cannot flood the database.
  for (let offset = 0; offset < resourcesToCheck.length; offset += authorizationBatchSize) {
    const batch = resourcesToCheck.slice(offset, offset + authorizationBatchSize);
    const results = await Promise.all(batch.map(async (resource) => {
      const access = await authorizeAccess({
        user,
        action: "read",
        resourceType,
        resourceId: resource._id,
        options,
      });
      return access.allowed ? resource._id.toString() : null;
    }));

    for (const id of results) {
      if (id) readableIds.add(id);
    }
  }

  return resources.filter((resource) => readableIds.has(resource._id.toString()));
}

/**
 * POST /api/starred/toggle
 * Toggles starred status of a file or directory for the authenticated user
 */
export const toggleStar = async (req, res) => {
  try {
    const userId = req.foundUser._id;
    const { resourceType, resourceId } = req.body;

    if (!resourceType || !resourceId || !["file", "directory"].includes(resourceType)) {
      return res.status(400).json({
        error: "Valid resourceType ('file' | 'directory') and resourceId are required",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(resourceId)) {
      return res.status(400).json({ error: "Invalid resource ID format" });
    }

    // Check authorization: User must have read access to star the item
    const auth = await authorizeAccess({
      user: req.foundUser,
      action: "read",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message || "Permission denied" });
    }

    const existing = await Starred.findOne({ userId, resourceId });
    if (existing) {
      await Starred.deleteOne({ _id: existing._id });
      return res.status(200).json({
        isStarred: false,
        resourceId,
        message: "Removed from Starred",
      });
    } else {
      await Starred.create({
        userId,
        resourceType,
        resourceId,
      });

      logActivity({
        userId,
        resourceType,
        resourceId,
        action: "star",
        details: {
          name: auth.resource?.name,
          extension: auth.resource?.extension,
          source: auth.resource?.source,
        },
      });

      return res.status(200).json({
        isStarred: true,
        resourceId,
        message: "Added to Starred",
      });
    }
  } catch (error) {
    console.error("toggleStar error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to toggle star status" });
  }
};

/**
 * GET /api/starred
 * Retrieves all starred files and directories for the authenticated user
 */
export const getStarredItems = async (req, res) => {
  try {
    const userId = req.foundUser._id;
    const starredRecords = await Starred.find({ userId }).sort({ createdAt: -1 }).lean();

    const fileIds = [];
    const dirIds = [];
    const starredMap = new Map();

    for (const record of starredRecords) {
      const idStr = record.resourceId.toString();
      starredMap.set(`${record.resourceType}_${idStr}`, record);
      if (record.resourceType === "file") {
        fileIds.push(record.resourceId);
      } else if (record.resourceType === "directory") {
        dirIds.push(record.resourceId);
      }
    }

    const [files, directories] = await Promise.all([
      File.find({ _id: { $in: fileIds }, isTrashed: { $ne: true } })
        .populate<{ userId: UserRecord }>("userId", "name email profile")
        .lean(),
      Directory.find({ _id: { $in: dirIds }, isTrashed: { $ne: true } })
        .populate<{ userId: UserRecord }>("userId", "name email profile")
        .lean(),
    ]);

    // Recheck current access before returning names, sizes, or ownership metadata. A saved Starred
    // entry can outlive a collaborator removal, so the access granted when it was starred is stale.
    const ticket = typeof req.query.ticket === "string" ? req.query.ticket : req.get("x-share-ticket") || undefined;
    const [readableFiles, readableDirectories] = await Promise.all([
      filterReadableResources(files, "file", req.foundUser, { ticket }),
      filterReadableResources(directories, "directory", req.foundUser, { ticket }),
    ]);

    // Check all existing documents (even if trashed) to only cleanup truly deleted orphaned records
    const [allExistingFiles, allExistingDirs] = await Promise.all([
      File.find({ _id: { $in: fileIds } }).select("_id").lean(),
      Directory.find({ _id: { $in: dirIds } }).select("_id").lean(),
    ]);

    const foundFileIdSet = new Set(allExistingFiles.map((f) => f._id.toString()));
    const foundDirIdSet = new Set(allExistingDirs.map((d) => d._id.toString()));

    const orphanedIds = [];
    for (const record of starredRecords) {
      const idStr = record.resourceId.toString();
      if (record.resourceType === "file" && !foundFileIdSet.has(idStr)) {
        orphanedIds.push(record._id);
      } else if (record.resourceType === "directory" && !foundDirIdSet.has(idStr)) {
        orphanedIds.push(record._id);
      }
    }

    if (orphanedIds.length > 0) {
      Starred.deleteMany({ _id: { $in: orphanedIds } }).catch(() => {});
    }

    const formattedFiles = readableFiles.map((f) => {
      const formatted = formatDocument(f);
      const meta = starredMap.get(`file_${f._id.toString()}`);
      return {
        id: formatted.id,
        name: f.name,
        size: toApiByteSize(f.size) ?? "0",
        extension: f.extension || "",
        createdAt: formatted.createdAt,
        updatedAt: formatted.updatedAt,
        isDirectory: false,
        type: "file",
        source: f.source || "meghvault",
        isStarred: true,
        starredAt: meta?.createdAt || formatted.createdAt,
        owner: {
          id: f.userId?._id?.toString() || "",
          name: f.userId?.name || (f.userId?.email ? f.userId.email.split("@")[0] : "Owner"),
          email: f.userId?.email || "",
          avatar: f.userId?.profile || null,
        },
      };
    });

    const formattedDirs = readableDirectories.map((d) => {
      const formatted = formatDocument(d);
      const meta = starredMap.get(`directory_${d._id.toString()}`);
      return {
        id: formatted.id,
        name: d.name,
        parentDirId: d.parentDirId?.toString() ?? null,
        color: d.color,
        size: toApiByteSize(d.size) ?? "0",
        createdAt: formatted.createdAt,
        updatedAt: formatted.updatedAt,
        isDirectory: true,
        type: "directory",
        source: d.source || "meghvault",
        isStarred: true,
        starredAt: meta?.createdAt || formatted.createdAt,
        owner: {
          id: d.userId?._id?.toString() || "",
          name: d.userId?.name || (d.userId?.email ? d.userId.email.split("@")[0] : "Owner"),
          email: d.userId?.email || "",
          avatar: d.userId?.profile || null,
        },
      };
    });

    return res.status(200).json({
      files: formattedFiles,
      directories: formattedDirs,
    });
  } catch (error) {
    console.error("getStarredItems error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve starred items" });
  }
};

/**
 * GET /api/starred/ids
 * Returns all starred item IDs for the authenticated user for instant UI sync
 */
export const getStarredIds = async (req, res) => {
  try {
    const userId = req.foundUser._id;
    const starred = await Starred.find({ userId }).select("resourceId").lean();
    const starredIds = starred.map((s) => s.resourceId.toString());
    return res.status(200).json({ starredIds });
  } catch (error) {
    console.error("getStarredIds error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch starred item IDs" });
  }
};
