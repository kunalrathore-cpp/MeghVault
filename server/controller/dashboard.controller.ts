import { safeLogError } from "../utils/safeLogError.util.js";
import Activity from "../models/activity.model.js";
import Directory from "../models/directory.model.js";
import File from "../models/file.model.js";
import Share from "../models/share.model.js";
import { toApiByteSize } from "../utils/byteSize.util.js";

const ACTIVITY_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_RECENT_FILE_CANDIDATES = 50;
const MAX_FOLDER_DEPTH = 64;

function toId(value) {
  return value?.toString?.() ?? "";
}

// Legacy records can predate Mongoose timestamps. ObjectId time is a stable creation-date fallback.
function timestampFromObjectId(value) {
  const id = toId(value);
  if (!/^[a-f\d]{24}$/i.test(id)) return "";
  const date = new Date(Number.parseInt(id.slice(0, 8), 16) * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}

function toIsoDate(value, fallbackId) {
  const date = value instanceof Date ? value : value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : timestampFromObjectId(fallbackId);
}

function isPasswordProtected(share) {
  return Boolean(share?.linkSettings?.isPasswordProtected && share?.linkSettings?.passwordHash);
}

function collaboratorPermission(share, userId) {
  const collaborator = share?.collaborators?.find((entry) => toId(entry.userId) === userId);
  if (!collaborator) return { matched: false, allowed: false };
  if (isPasswordProtected(share)) return { matched: true, allowed: false };
  return {
    matched: true,
    allowed: collaborator.role === "viewer" || collaborator.role === "collaborator",
  };
}

async function getRecentFiles(user, cutoff) {
  const userId = user._id;
  const userIdString = toId(userId);
  const activityRows = await Activity.find({
    userId,
    resourceType: "file",
    createdAt: { $gte: cutoff },
  })
    .sort({ createdAt: -1 })
    .limit(MAX_RECENT_FILE_CANDIDATES)
    .select("resourceId createdAt")
    .lean();

  const uniqueActivities = [];
  const seenIds = new Set();
  for (const activity of activityRows) {
    const id = toId(activity.resourceId);
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    uniqueActivities.push({ id, createdAt: activity.createdAt });
  }
  if (!uniqueActivities.length) return [];

  const files = await File.find({
    _id: { $in: uniqueActivities.map((activity) => activity.id) },
    isTrashed: { $ne: true },
  })
    .select("_id name extension size userId parentDirId source createdAt updatedAt")
    .lean();
  if (!files.length) return [];

  const fileById = new Map(files.map((file) => [toId(file._id), file]));
  const nonOwnedFiles = files.filter((file) => toId(file.userId) !== userIdString);
  const parentIds = new Map(
    nonOwnedFiles
      .filter((file) => file.parentDirId)
      .map((file) => [toId(file.parentDirId), file.parentDirId]),
  );

  let parentPaths = [];
  if (parentIds.size) {
    parentPaths = await Directory.aggregate([
      { $match: { _id: { $in: [...parentIds.values()] }, isTrashed: { $ne: true } } },
      {
        $graphLookup: {
          from: Directory.collection.name,
          startWith: "$parentDirId",
          connectFromField: "parentDirId",
          connectToField: "_id",
          as: "ancestors",
          depthField: "distance",
          maxDepth: MAX_FOLDER_DEPTH,
          restrictSearchWithMatch: { isTrashed: { $ne: true } },
        },
      },
      { $project: { _id: 1, ancestors: 1 } },
    ]);
  }

  const pathsByParentId = new Map();
  const ancestorIds = new Set();
  for (const parentPath of parentPaths) {
    const parentId = toId(parentPath._id);
    const ancestors = (parentPath.ancestors ?? [])
      .map((directory) => ({ id: toId(directory._id), distance: Number(directory.distance) + 1 }))
      .filter((directory) => directory.id)
      .sort((first, second) => first.distance - second.distance);
    const path = [{ id: parentId, distance: 0 }, ...ancestors];
    pathsByParentId.set(parentId, path);
    for (const directory of path) ancestorIds.add(directory.id);
  }

  const shareResourceIds = [
    ...files.map((file) => toId(file._id)),
    ...ancestorIds,
  ];
  const shares = await Share.find({
    resourceId: { $in: shareResourceIds },
    "collaborators.userId": userId,
  })
    .select("resourceType resourceId collaborators.userId collaborators.role linkSettings.isPasswordProtected linkSettings.passwordHash")
    .lean();
  const sharesByResource = new Map(
    shares.map((share) => [share.resourceType + ":" + toId(share.resourceId), share]),
  );

  function canReadFile(file) {
    if (toId(file.userId) === userIdString) return true;

    const directShare = sharesByResource.get("file:" + toId(file._id));
    const directPermission = collaboratorPermission(directShare, userIdString);
    if (directPermission.matched) return directPermission.allowed;

    const parentPath = pathsByParentId.get(toId(file.parentDirId)) ?? [];
    for (const directory of parentPath) {
      const inheritedShare = sharesByResource.get("directory:" + directory.id);
      const permission = collaboratorPermission(inheritedShare, userIdString);
      if (permission.matched) return permission.allowed;
    }
    return false;
  }

  const recentFiles = uniqueActivities
    .flatMap((activity) => {
      const file = fileById.get(activity.id);
      if (!file || !canReadFile(file)) return [];
      return [{
        id: activity.id,
        kind: "file",
        name: file.name,
        parentId: toId(file.parentDirId) || null,
        source: file.source || "meghvault",
        sizeBytes: toApiByteSize(file.size) ?? undefined,
        modifiedAt: toIsoDate(file.updatedAt ?? file.createdAt, file._id),
        lastActivityAt: toIsoDate(activity.createdAt, activity.id),
      }];
    })
    .slice(0, 5);

  return recentFiles;
}

export async function getDashboardSummary(req, res) {
  try {
    const user = req.foundUser;
    const userId = user._id;
    const root = await Directory.findOne({
      _id: user.rootDirId,
      userId,
      isTrashed: { $ne: true },
    }).select("_id").lean();

    if (!root) {
      return res.status(404).json({ error: "Your drive folder could not be found." });
    }

    const cutoff = new Date(Date.now() - ACTIVITY_WINDOW_MS);
    const [rootFileCount, sharedCountRows, recentActivityCount, folders, recentFiles] = await Promise.all([
      File.countDocuments({ userId, parentDirId: root._id, isTrashed: { $ne: true } }),
      Share.aggregate([
        { $match: { resourceType: "file", "collaborators.userId": userId } },
        {
          $lookup: {
            from: File.collection.name,
            localField: "resourceId",
            foreignField: "_id",
            as: "file",
          },
        },
        { $unwind: "$file" },
        { $match: { "file.isTrashed": { $ne: true } } },
        { $count: "count" },
      ]),
      Activity.countDocuments({ userId, createdAt: { $gte: cutoff } }),
      Directory.aggregate([
        { $match: { userId, parentDirId: root._id, isTrashed: { $ne: true } } },
        { $addFields: { dashboardModifiedAt: { $ifNull: ["$updatedAt", "$createdAt"] } } },
        { $sort: { dashboardModifiedAt: -1, _id: -1 } },
        { $limit: 4 },
        { $project: { _id: 1, name: 1, source: 1, color: 1, size: 1, createdAt: 1, updatedAt: 1, dashboardModifiedAt: 1 } },
      ]),
      getRecentFiles(user, cutoff),
    ]);

    const folderIds = folders.map((folder) => folder._id);
    const [fileCounts, directoryCounts] = folderIds.length
      ? await Promise.all([
          File.aggregate([
            { $match: { userId, parentDirId: { $in: folderIds }, isTrashed: { $ne: true } } },
            { $group: { _id: "$parentDirId", count: { $sum: 1 } } },
          ]),
          Directory.aggregate([
            { $match: { userId, parentDirId: { $in: folderIds }, isTrashed: { $ne: true } } },
            { $group: { _id: "$parentDirId", count: { $sum: 1 } } },
          ]),
        ])
      : [[], []];

    const itemCounts = new Map();
    for (const row of [...fileCounts, ...directoryCounts]) {
      const id = toId(row._id);
      itemCounts.set(id, (itemCounts.get(id) ?? 0) + row.count);
    }

    return res.status(200).json({
      stats: {
        rootFileCount,
        sharedFileCount: sharedCountRows[0]?.count ?? 0,
        recentActivityCount,
      },
      folders: folders.map((folder) => ({
        id: toId(folder._id),
        kind: "folder",
        parentId: null,
        name: folder.name,
        source: folder.source || "meghvault",
        color: folder.color,
        sizeBytes: toApiByteSize(folder.size) ?? "0",
        itemCount: itemCounts.get(toId(folder._id)) ?? 0,
        modifiedAt: toIsoDate(folder.dashboardModifiedAt ?? folder.updatedAt ?? folder.createdAt, folder._id),
      })),
      recentFiles,
    });
  } catch (error) {
    console.error("getDashboardSummary error:", safeLogError(error));
    return res.status(500).json({ error: "Could not load your dashboard." });
  }
}
