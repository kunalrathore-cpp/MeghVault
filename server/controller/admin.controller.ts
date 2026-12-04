import { safeLogError } from "../utils/safeLogError.util.js";
import { deleteAccountAtomically, lockAdminMembership } from "../services/accountDeletion.service.js";
import { buildDirectoryBreadcrumbs } from "../utils/breadcrumb.util.js";
import User from "../models/user.model.js";
import Session from "../models/session.model.js";
import File from "../models/file.model.js";
import Directory from "../models/directory.model.js";
import { rm } from "node:fs/promises";
import path from "node:path";
import { receiveUpload, sendUploadError, UploadError } from "../utils/uploadLimit.util.js";
import { getUserUploadLimit } from "../utils/uploadLimit.util.js";
import { getStorageSummary, storeFileWithQuota } from "../services/storageQuota.service.js";
import mongoose from "mongoose";
import { getStorageDirectory } from "../utils/storagePath.util.js";
import { logActivity } from "../utils/logActivity.util.js";
import { toApiByteSize } from "../utils/byteSize.util.js";

function recordedDate(value: Date | undefined, id: unknown) {
  if (value && Number.isFinite(new Date(value).getTime())) return value;
  const hex = String(id);
  if (!/^[a-f\d]{24}$/i.test(hex)) return undefined;
  return new Date(Number.parseInt(hex.slice(0, 8), 16) * 1000);
}

type FolderStats = { modifiedAt: Date | null; itemCount: number | null };

async function folderStatsForChildren(folderIds: mongoose.Types.ObjectId[], ownerId: mongoose.Types.ObjectId): Promise<Map<string, FolderStats>> {
  const stats = new Map(folderIds.map((id) => [id.toString(), { modifiedAt: null, itemCount: 0 } as FolderStats]));
  const rootByDirectory = new Map(folderIds.map((id) => [id.toString(), id.toString()]));
  const seen = new Set(rootByDirectory.keys());
  let frontier = folderIds;
  let visited = 0;
  let depth = 0;
  while (frontier.length && visited < 2500 && depth++ < 32) {
    const [folders, files] = await Promise.all([
      Directory.find({ parentDirId: { $in: frontier }, userId: ownerId, isTrashed: { $ne: true } }).select("_id parentDirId updatedAt").limit(2501).maxTimeMS(3_000).lean(),
      File.find({ parentDirId: { $in: frontier }, userId: ownerId, isTrashed: { $ne: true } }).select("_id parentDirId updatedAt").limit(2501).maxTimeMS(3_000).lean(),
    ]) as unknown as [Array<{ _id: mongoose.Types.ObjectId; parentDirId: mongoose.Types.ObjectId; updatedAt?: Date }>, Array<{ _id: mongoose.Types.ObjectId; parentDirId: mongoose.Types.ObjectId; updatedAt?: Date }>];
    visited += folders.length + files.length;
    if (visited > 2500) break;
    const next: mongoose.Types.ObjectId[] = [];
    for (const folder of folders) {
      const parentRoot = rootByDirectory.get(folder.parentDirId.toString());
      if (!parentRoot || seen.has(folder._id.toString())) continue;
      seen.add(folder._id.toString());
      rootByDirectory.set(folder._id.toString(), parentRoot);
      next.push(folder._id);
      const entry = stats.get(parentRoot)!;
      entry.itemCount = (entry.itemCount ?? 0) + 1;
      if (folder.updatedAt && (!entry.modifiedAt || folder.updatedAt > entry.modifiedAt)) entry.modifiedAt = folder.updatedAt;
    }
    for (const file of files) {
      const root = rootByDirectory.get(file.parentDirId.toString());
      const entry = root ? stats.get(root) : undefined;
      if (!entry) continue;
      entry.itemCount = (entry.itemCount ?? 0) + 1;
      const date = file.updatedAt;
      if (date && (!entry.modifiedAt || date > entry.modifiedAt)) entry.modifiedAt = date;
    }
    frontier = next;
  }
  if (frontier.length) for (const entry of stats.values()) entry.itemCount = null;
  return stats;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getUserCreatedAt(user: { _id: unknown; createdAt?: Date | string | null }) {
  const storedDate = user.createdAt;
  if (storedDate) {
    const date = storedDate instanceof Date ? storedDate : new Date(storedDate);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }

  // Legacy User documents predate schema timestamps. Their ObjectId embeds
  // the creation second, which gives the UI a stable joined date for them.
  const id = String(user._id);
  if (!/^[a-f\d]{24}$/i.test(id)) return undefined;
  const seconds = Number.parseInt(id.slice(0, 8), 16);
  const date = new Date(seconds * 1000);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

/**
 * Verify Admin Access Endpoint
 */
export const verifyAdminAccess = async (req, res) => {
  return res.status(200).json({
    authorized: true,
    user: {
      id: req.foundUser._id,
      name: req.foundUser.name,
      email: req.foundUser.email,
      role: req.foundUser.role,
    },
  });
};

/**
 * Get System-wide Admin Telemetry (User and Session counts)
 */
export const getAdminStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const adminsCount = await User.countDocuments({ role: "Admin" });

    // Active users: count of distinct users with a live session
    const activeSessionUserIds = await Session.distinct("userId");
    const activeUsers = activeSessionUserIds.length;

    return res.status(200).json({
      totalUsers,
      activeUsers,
      adminsCount,
    });
  } catch (error) {
    console.error("Admin stats error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch admin stats" });
  }
};

/**
 * Get all users list with role, status, and zero storage metrics
 */
export const getAllUsers = async (req, res) => {
  try {
    const { filter, search } = req.query;
    const currentAdminId = req.foundUser._id.toString();

    const query: Record<string, any> = {};

    if (filter === "admins") {
      query.role = "Admin";
    }

    if (search && search.trim()) {
      const q = new RegExp(escapeRegExp(search.trim()), "i");
      query.$or = [
        { name: q },
        { email: q },
      ];
    }

    const users = await User.find(query).sort({ _id: -1 }).lean();
    const activeUserIdsSet = new Set(
      (await Session.distinct("userId")).map((id) => id.toString())
    );

    const usersWithStats = users
      .map((u) => {
        const uId = u._id.toString();
        const isActive = activeUserIdsSet.has(uId);

        if (filter === "active" && !isActive) {
          return null;
        }

        const isCurrentUser = uId === currentAdminId;
        const isAdmin = u.role === "Admin";
        // Check rule: Cannot delete self AND cannot delete other admin
        const canDelete = !isCurrentUser && !isAdmin;

        return {
          id: uId,
          name: u.name || (u.email ? u.email.split("@")[0] : "User"),
          email: u.email,
          avatar: u.profile,
          role: u.role || "User",
          status: isActive ? "Active" : "Logged Out",
          isCurrentUser,
          canDelete,
          createdAt: getUserCreatedAt(u),
        };
      })
      .filter(Boolean);

    return res.status(200).json(usersWithStats);
  } catch (error) {
    console.error("Admin users list error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch users" });
  }
};

/** Fetch a bounded page for the TypeScript Admin dashboard. */
export const getAdminUsersPage = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(req.query.limit) || 8));
    const role = typeof req.query.role === "string" ? req.query.role : "all";
    const status = typeof req.query.status === "string" ? req.query.status : "all";
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const currentAdminId = req.foundUser._id.toString();
    const query: Record<string, any> = {};

    if (role === "Admin" || role === "User") query.role = role;
    if (search) {
      const expression = new RegExp(escapeRegExp(search), "i");
      query.$or = [{ name: expression }, { email: expression }];
    }

    let activeUserIds: unknown[] = [];
    if (status !== "all") {
      activeUserIds = await Session.distinct("userId");
      query._id = status === "active" ? { $in: activeUserIds } : { $nin: activeUserIds };
    }

    const [totalCount, users] = await Promise.all([
      User.countDocuments(query),
      User.find(query)
        .select("name email profile role createdAt")
        .sort({ _id: -1 })
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .lean(),
    ]);
    const pageUserIds = users.map((user) => user._id);
    const pageActiveIds = await Session.distinct("userId", { userId: { $in: pageUserIds } });
    const pageActiveSet = new Set(pageActiveIds.map((id) => id.toString()));

    return res.status(200).json({
      users: users.map((user) => {
        const id = user._id.toString();
        const isCurrentUser = id === currentAdminId;
        const isAdmin = user.role === "Admin";
        return {
          id,
          name: user.name || user.email?.split("@")[0] || "User",
          email: user.email,
          avatar: user.profile,
          role: user.role || "User",
          status: pageActiveSet.has(id) ? "Active" : "Logged Out",
          isCurrentUser,
          canDelete: !isCurrentUser && !isAdmin,
          createdAt: getUserCreatedAt(user),
        };
      }),
      totalCount,
      page,
      pageSize,
    });
  } catch (error) {
    console.error("Admin paginated users error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch users" });
  }
};

/**
 * Get user by ID
 */
export const getUserById = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId).lean();

    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const activeSession = await Session.findOne({ userId }).lean();

    return res.status(200).json({
      id: user._id.toString(),
      name: user.name || (user.email ? user.email.split("@")[0] : "User"),
      email: user.email,
      avatar: user.profile,
      role: user.role || "User",
      status: activeSession ? "Active" : "Logged Out",
      authProvider: user.authProvider,
      createdAt: getUserCreatedAt(user),
    });
  } catch (error) {
    console.error("Admin getUserById error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch user details" });
  }
};

/**
 * Get target user's files and directories for Admin inspection
 */
export const getUserStorage = async (req, res) => {
  try {
    const { userId } = req.params;
    const { dirId } = req.query;

    const targetUser = await User.findById(userId)
      .select("name email profile role rootDirId createdAt maxStorageInBytes")
      .maxTimeMS(5_000)
      .lean();
    if (!targetUser) {
      return res.status(404).json({ error: "User not found" });
    }

    // 1. Locate the user's root directory without mutating their storage.
    let rootDir = null;
    if (targetUser.rootDirId) {
      rootDir = await Directory.findOne({
        _id: targetUser.rootDirId,
        userId: targetUser._id,
      })
        .select("_id name parentDirId userId color")
        .maxTimeMS(5_000)
        .lean();
    }
    if (!rootDir) {
      rootDir = await Directory.findOne({
        parentDirId: null,
        userId: targetUser._id,
      })
        .select("_id name parentDirId userId color")
        .maxTimeMS(5_000)
        .lean();
    }
    if (!rootDir) {
      return res.status(200).json({
        user: {
          id: targetUser._id.toString(),
          name: targetUser.name || (targetUser.email ? targetUser.email.split("@")[0] : "User"),
          email: targetUser.email,
          avatar: targetUser.profile,
          role: targetUser.role || "User",
          createdAt: getUserCreatedAt(targetUser),
        },
        currentDirectoryId: "root",
        currentDirectoryName: "root",
        breadcrumbs: [{ id: "root", name: "root" }],
        directories: [],
        files: [],
      });
    }

    // 2. Resolve current target directory
    let currentDir = rootDir;
    if (dirId && dirId !== "root" && dirId !== rootDir._id.toString()) {
      const foundDir = await Directory.findOne({
        _id: dirId,
        userId: targetUser._id,
      })
        .select("_id name parentDirId userId color")
        .maxTimeMS(5_000)
        .lean();
      if (foundDir) {
        currentDir = foundDir;
      }
    }

    // 3. Fetch subdirectories and files
    const [rawDirs, rawFiles] = await Promise.all([
      Directory.find({
        parentDirId: currentDir._id,
        userId: targetUser._id,
        isTrashed: { $ne: true },
      })
        .select("_id name size createdAt updatedAt color")
        .maxTimeMS(5_000)
        .lean(),
      File.find({
        parentDirId: currentDir._id,
        userId: targetUser._id,
        isTrashed: { $ne: true },
      })
        .select("_id name size extension createdAt updatedAt")
        .maxTimeMS(5_000)
        .lean(),
    ]);

    const folderStats = await folderStatsForChildren(rawDirs.map((d) => d._id), targetUser._id).catch(() => new Map<string, FolderStats>());
    const formattedDirs = rawDirs.map((d) => {
      const stats = folderStats.get(d._id.toString());
      return {
      id: d._id.toString(),
      name: d.name,
      createdAt: recordedDate(d.createdAt, d._id),
      updatedAt: d.updatedAt ?? stats?.modifiedAt ?? recordedDate(undefined, d._id),
      isDirectory: true,
      type: "directory",
      color: d.color,
      size: toApiByteSize(d.size) ?? "0",
      itemCount: stats?.itemCount ?? null,
      };
    });

    const formattedFiles = rawFiles.map((f) => ({
      id: f._id.toString(),
      name: f.name,
      size: toApiByteSize(f.size) ?? "0",
      extension: f.extension,
      createdAt: recordedDate(f.createdAt, f._id),
      updatedAt: f.updatedAt ?? recordedDate(undefined, f._id),
      isDirectory: false,
      type: "file",
    }));

    const isRoot = String(currentDir._id) === String(rootDir._id);
    const breadcrumbs = (await buildDirectoryBreadcrumbs(currentDir._id, rootDir._id)).map((crumb) => crumb.id === null ? { id: "root", name: "root" } : crumb);

    return res.status(200).json({
      user: {
        id: targetUser._id.toString(),
        name:
          targetUser.name ||
          (targetUser.email ? targetUser.email.split("@")[0] : "User"),
        email: targetUser.email,
        avatar: targetUser.profile,
        role: targetUser.role || "User",
        createdAt: getUserCreatedAt(targetUser),
      },
      storage: await getStorageSummary(targetUser),
      currentDirectoryId: isRoot ? "root" : currentDir._id.toString(),
      currentDirectoryName: isRoot ? "root" : currentDir.name,
      breadcrumbs,
      directories: formattedDirs,
      files: formattedFiles,
    });
  } catch (error) {
    console.error("Admin getUserStorage error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to fetch user storage" });
  }
};

async function adminTargetDirectory(userId: string, parentId?: string | null) {
  const owner = await User.findById(userId).select("_id rootDirId").lean();
  if (!owner) return null;
  const directory = parentId
    ? await Directory.findOne({ _id: parentId, userId: owner._id, isTrashed: { $ne: true } }).lean()
    : owner.rootDirId
      ? await Directory.findOne({ _id: owner.rootDirId, userId: owner._id, isTrashed: { $ne: true } }).lean()
      : await Directory.findOne({ parentDirId: null, userId: owner._id, isTrashed: { $ne: true } }).lean();
  return directory ? { owner, directory } : null;
}

export const adminCreateFolder = async (req, res) => {
  try {
    const target = await adminTargetDirectory(req.params.userId, req.body.parentId);
    if (!target) return res.status(404).json({ error: "User folder not found." });
    const created = await Directory.create({
      name: req.body.name,
      parentDirId: target.directory._id,
      userId: target.owner._id,
    });
    logActivity({ userId: req.foundUser._id, resourceType: "directory", resourceId: created._id, action: "upload", details: { name: created.name } });
    return res.status(201).json({ id: created._id.toString() });
  } catch (error) {
    console.error("Admin folder creation failed:", safeLogError(error));
    return res.status(500).json({ error: "Could not create the folder." });
  }
};

export const adminUploadFile = async (req, res) => {
  let destination: string | undefined;
  let received = false;
  const id = new mongoose.Types.ObjectId();
  try {
    const encodedName = req.header("x-file-name");
    let name: string;
    try { name = decodeURIComponent(encodedName || "").trim(); }
    catch { throw new UploadError(400, "Invalid file name."); }
    if (!name || name.length > 255 || /[<>:"/\\|?*\x00-\x1f]/.test(name)) {
      throw new UploadError(400, "Invalid file name.");
    }
    const parentId = req.query.dirId ? String(req.query.dirId) : null;
    if (parentId && !mongoose.Types.ObjectId.isValid(parentId)) throw new UploadError(400, "Invalid folder.");
    const target = await adminTargetDirectory(req.params.userId, parentId);
    if (!target) throw new UploadError(404, "User folder not found.");
    const extension = path.extname(name);
    destination = path.join(getStorageDirectory(), `${id}${extension}`);
    const expected = req.header("x-file-size") ?? req.header("content-length");
    const file = await storeFileWithQuota({ _id: id, name, extension, parentDirId: target.directory._id, userId: target.owner._id }, getUserUploadLimit(req.foundUser), expected === undefined ? undefined : Number(expected), async (quotaGuard) => {
      const size = await receiveUpload(req, res, destination!, quotaGuard);
      received = true;
      return size;
    });
    const size = Number(file.size);
    logActivity({ userId: req.foundUser._id, resourceType: "file", resourceId: id, action: "upload", details: { name, extension, size } });
    return res.status(201).json({ id: id.toString() });
  } catch (error) {
    if (received && destination) {
      await rm(destination, { force: true }).catch((cleanupError) => console.error("Admin upload cleanup failed:", safeLogError(cleanupError)));
      await File.deleteOne({ _id: id }).catch((cleanupError) => console.error("Admin upload rollback failed:", safeLogError(cleanupError)));
    }
    if (!(error instanceof UploadError)) console.error("Admin upload failed:", safeLogError(error));
    return sendUploadError(req, res, error);
  }
};

/**
 * Update Role for a user (RBAC: "Admin" | "User")
 */
export const updateUserRole = async (req, res) => {
  try {
    const { userId } = req.params;
    const { role } = req.body;

    if (!["Admin", "User"].includes(role)) {
      return res.status(400).json({ error: 'Role must be either "Admin" or "User"' });
    }

    const dbSession = await mongoose.startSession();
    let updatedUser;
    try { await dbSession.withTransaction(async () => {
      await lockAdminMembership(dbSession);
      const target = await User.findById(userId).session(dbSession).lean();
      if (target?.role === "Admin" && role !== "Admin" && await User.countDocuments({ role: "Admin" }).session(dbSession) <= 1) {
        throw Object.assign(new Error("Cannot demote the sole administrator"), { status: 403 });
      }
      updatedUser = await User.findByIdAndUpdate(userId, { $set: { role } }, { returnDocument: "after", runValidators: true, session: dbSession }).lean();
    }); } finally { await dbSession.endSession(); }

    if (!updatedUser) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json({
      message: `User role updated to ${role} successfully`,
      user: {
        id: updatedUser._id,
        email: updatedUser.email,
        role: updatedUser.role,
      },
    });
  } catch (error) {
    console.error("Update role error:", safeLogError(error));
    return res.status(error.status || 500).json({ error: error.status === 403 ? error.message : "Failed to update role" });
  }
};

/**
 * Force logout user session(s)
 */
export const forceLogoutUser = async (req, res) => {
  try {
    const { userId } = req.params;
    const sessionCount = await Session.countDocuments({ userId });
    if (sessionCount === 0) {
      return res.status(200).json({ message: "User does not have any active sessions" });
    }
    await Session.deleteMany({ userId });
    return res.status(200).json({ message: "User session(s) terminated successfully" });
  } catch (error) {
    console.error("Force logout error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to logout user sessions" });
  }
};

/**
 * Delete User Account & Files
 * Checks enforced:
 * 1. Admin cannot delete itself
 * 2. Admin cannot delete other admin
 */
export const deleteUserAccount = async (req, res) => {
  try {
    const { userId } = req.params;
    const currentAdminId = req.foundUser._id.toString();

    // Check 1: Admin cannot delete themselves
    if (currentAdminId === userId) {
      return res.status(400).json({
        error: "Action Denied: You cannot delete your own admin account.",
        code: "CANNOT_DELETE_SELF",
      });
    }

    // Check 2: Admin cannot delete other administrators
    const targetUser = await User.findById(userId);
    if (!targetUser) {
      return res.status(404).json({ error: "User not found" });
    }

    if (targetUser.role === "Admin") {
      return res.status(403).json({
        error: "Action Denied: Administrators cannot delete other administrators.",
        code: "CANNOT_DELETE_ADMIN",
      });
    }

    await deleteAccountAtomically(new mongoose.Types.ObjectId(userId), true);

    return res.status(200).json({ message: "User account and all records deleted successfully" });
  } catch (error) {
    console.error("Delete user error:", safeLogError(error));
    return res.status(error.status || 500).json({ error: error.status === 403 ? error.message : "Failed to delete user account" });
  }
};
