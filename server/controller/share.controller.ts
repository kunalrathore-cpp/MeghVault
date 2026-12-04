import { safeLogError } from "../utils/safeLogError.util.js";
import { buildDirectoryBreadcrumbs } from "../utils/breadcrumb.util.js";
import { deliverMedia, diskMediaHeaders } from "../services/mediaDelivery.service.js";
import { copyFileWithQuota } from "../services/storageQuota.service.js";
import { getUserUploadLimit, UploadError } from "../utils/uploadLimit.util.js";
import mongoose from "mongoose";
import crypto from "crypto";
import bcrypt from "bcrypt";
import path from "path";
import fs from "fs";
import Share from "../models/share.model.js";
import type { ShareCollaborator, UserRecord } from "../types/records.js";
import User from "../models/user.model.js";
import File from "../models/file.model.js";
import Directory from "../models/directory.model.js";
import { authorizeAccess, generateAuthTicket, getAncestorDirectoryIds, verifyAuthTicket } from "../utils/authorizeAccess.util.js";
import { getStorageDirectory } from "../utils/storagePath.util.js";
import { logActivity } from "../utils/logActivity.util.js";
import { toApiByteSize } from "../utils/byteSize.util.js";
import { downloadDirById } from "./directory.controller.js";
import { getGeneralClearCookieOptions } from "../utils/cookie.util.js";

/**
 * Generate a clean, URL-safe share token (12 characters)
 */
function generateShareToken() {
  return crypto.randomBytes(9).toString("base64url").replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);
}

/**
 * Convert user-friendly expiration options to a target Date
 */
function calculateExpirationDate(option) {
  if (!option || option === "never") return null;
  const now = Date.now();
  switch (option) {
    case "1h":
      return new Date(now + 60 * 60 * 1000);
    case "24h":
      return new Date(now + 24 * 60 * 60 * 1000);
    case "7d":
      return new Date(now + 7 * 24 * 60 * 60 * 1000);
    case "30d":
      return new Date(now + 30 * 24 * 60 * 60 * 1000);
    default:
      return null;
  }
}

/**
 * Get or automatically create the Share document for a given resource
 */
async function findOrCreateShare(resourceType, resourceId, currentUserId) {
  let share = await Share.findOne({ resourceType, resourceId });
  if (!share) {
    // Find the resource owner
    let ownerId = currentUserId;
    if (resourceType === "file") {
      const file = await File.findById(resourceId).select("userId").lean();
      if (file) ownerId = file.userId;
    } else if (resourceType === "directory") {
      const dir = await Directory.findById(resourceId).select("userId").lean();
      if (dir) ownerId = dir.userId;
    }

    share = await Share.create({
      resourceType,
      resourceId,
      ownerId,
      collaborators: [],
      linkSettings: {
        isEnabled: false,
        shareToken: generateShareToken(),
        visibility: "restricted",
        expiresAt: null,
        allowDownload: true,
        isPasswordProtected: false,
        passwordHash: null,
      },
    });
  } else if (!share.linkSettings?.shareToken) {
    // Ensure token exists
    share.linkSettings.shareToken = generateShareToken();
    await share.save();
  }
  return share;
}

/**
 * GET /api/share/:resourceType/:resourceId
 * Retrieve share settings, owner details, collaborators, and link settings
 */
export const getShareSettings = async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params;
    const currentUser = req.foundUser;

    // Check authorization: User must have read access
    const auth = await authorizeAccess({
      user: currentUser,
      action: "read",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const resource = auth.resource;
    const share = await findOrCreateShare(resourceType, resourceId, currentUser._id);

    // Fetch owner details
    const owner = await User.findById(share.ownerId)
      .select("_id name email profile role")
      .lean();

    const ownerData = {
      id: owner?._id?.toString() || share.ownerId.toString(),
      name: owner?.name || (owner?.email ? owner.email.split("@")[0] : "Owner"),
      email: owner?.email || "",
      avatar: owner?.profile || null,
      isCurrentUser: owner?._id?.toString() === currentUser._id.toString(),
    };

    const size = toApiByteSize(resource.size) ?? "0";

    return res.status(200).json({
      resource: {
        id: resource._id.toString(),
        name: resource.name,
        type: resourceType,
        extension: resource.extension || "",
        size,
        source: resource.source || "meghvault",
      },
      owner: ownerData,
      collaborators: share.collaborators.map((c) => ({
        userId: c.userId.toString(),
        name: c.name || (c.email ? c.email.split("@")[0] : "User"),
        email: c.email,
        avatar: c.avatar,
        role: c.role,
        addedAt: c.addedAt,
        isCurrentUser: c.userId.toString() === currentUser._id.toString(),
      })),
      linkSettings: {
        isEnabled: share.linkSettings.isEnabled,
        shareToken: share.linkSettings.shareToken,
        visibility: share.linkSettings.visibility,
        expiresAt: share.linkSettings.expiresAt,
        allowDownload: share.linkSettings.allowDownload,
        isPasswordProtected: Boolean(share.linkSettings.isPasswordProtected),
        hasPassword: Boolean(share.linkSettings.passwordHash),
      },
      currentUserRole: auth.role,
      isOwner: auth.role === "owner" || auth.role === "admin",
    });
  } catch (error) {
    console.error("getShareSettings error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve share settings" });
  }
};

/**
 * GET /api/share/users/search
 * Search registered users to add as collaborators (excludes current user and owner)
 */
export const searchShareableUsers = async (req, res) => {
  try {
    const { q = "", resourceType, resourceId } = req.query;
    const currentUser = req.foundUser;
    const cleanQ = q.trim();

    // Never enumerate accounts. A complete email address is required before any lookup.
    if (!cleanQ) return res.status(200).json({ users: [] });

    // Account discovery is only available to a user allowed to manage this resource's sharing.
    const auth = await authorizeAccess({
      user: currentUser,
      action: "share",
      resourceType,
      resourceId,
    });
    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    // Determine existing collaborators and owner to exclude
    const existingCollabIds = new Set<string>();
    let ownerId = auth.resource.userId?.toString() ?? currentUser._id.toString();
    const share = await Share.findOne({ resourceType, resourceId })
      .select("ownerId collaborators.userId")
      .lean();
    if (share) {
      ownerId = share.ownerId?.toString() ?? ownerId;
      share.collaborators?.forEach((collaborator) => existingCollabIds.add(collaborator.userId.toString()));
    }

    const filter: Record<string, any> = {
      _id: { $ne: currentUser._id },
    };

    if (ownerId && ownerId !== currentUser._id.toString() && mongoose.Types.ObjectId.isValid(ownerId)) {
      filter._id = { $nin: [currentUser._id, new mongoose.Types.ObjectId(ownerId)] };
    }

    filter.email = cleanQ.toLowerCase();

    const users = await User.find(filter)
      .select("_id name email profile role")
      .limit(1)
      .lean();

    const formattedUsers = users.map((u) => ({
      id: u._id.toString(),
      name: u.name || (u.email ? u.email.split("@")[0] : "User"),
      email: u.email,
      avatar: u.profile || null,
      role: u.role || "User",
      isCollaborator: existingCollabIds.has(u._id.toString()),
    }));

    return res.status(200).json({ users: formattedUsers });
  } catch (error) {
    console.error("searchShareableUsers error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to search users" });
  }
};

/**
 * POST /api/share/:resourceType/:resourceId/collaborators
 * Invite one or multiple collaborators by email address or user IDs
 */
export const inviteCollaborator = async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params;
    const { email, userIds, users: multiUsers, role = "collaborator" } = req.body;
    const currentUser = req.foundUser;

    // Check authorization: Only Owner or Admin can manage sharing
    const auth = await authorizeAccess({
      user: currentUser,
      action: "share",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const share = await findOrCreateShare(resourceType, resourceId, currentUser._id);
    const owner = await User.findById(share.ownerId).lean();
    const ownerEmail = owner?.email ? owner.email.toLowerCase() : "";

    // Normalize targets to add
    const targetsToProcess = [];

    if (Array.isArray(userIds) && userIds.length > 0) {
      const foundUsers = await User.find({ _id: { $in: userIds } }).lean();
      for (const u of foundUsers) {
        targetsToProcess.push({ user: u, role });
      }
    } else if (Array.isArray(multiUsers) && multiUsers.length > 0) {
      const ids = multiUsers.map((m) => m.id || m.userId).filter(Boolean);
      const emails = multiUsers.map((m) => m.email?.toLowerCase()).filter(Boolean);
      const foundUsers = await User.find({
        $or: [{ _id: { $in: ids } }, { email: { $in: emails } }],
      }).lean();

      for (const u of foundUsers) {
        const item = multiUsers.find(
          (m) =>
            (m.id && m.id === u._id.toString()) ||
            (m.email && m.email.toLowerCase() === u.email.toLowerCase())
        );
        targetsToProcess.push({ user: u, role: item?.role || role });
      }
    } else if (email && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      if (cleanEmail === ownerEmail) {
        return res.status(400).json({ error: "Cannot invite the resource owner as a collaborator" });
      }
      const targetUser = await User.findOne({ email: cleanEmail }).lean();
      if (!targetUser) {
        return res.status(404).json({
          error: `No user found with email "${cleanEmail}". Collaborators must have a registered MeghVault account.`,
        });
      }
      targetsToProcess.push({ user: targetUser, role });
    } else {
      return res.status(400).json({ error: "No valid users or email provided to invite" });
    }

    let addedCount = 0;
    for (const { user, role: userRole } of targetsToProcess) {
      if (user.email.toLowerCase() === ownerEmail) continue;

      const existingIndex = share.collaborators.findIndex(
        (c) => c.userId.toString() === user._id.toString() || c.email === user.email.toLowerCase()
      );

      const assignedRole = userRole === "editor" || userRole === "collaborator" ? "collaborator" : "viewer";

      const record: ShareCollaborator = {
        userId: user._id,
        name: user.name || user.email.split("@")[0],
        email: user.email,
        avatar: user.profile || null,
        role: assignedRole,
        addedAt: new Date(),
      };

      if (existingIndex >= 0) {
        share.collaborators[existingIndex] = record;
      } else {
        share.collaborators.push(record);
      }
      addedCount++;
    }

    await share.save();

    if (addedCount > 0) {
      const emailList = targetsToProcess.map((t) => t.user.email).filter(Boolean).join(", ");
      logActivity({
        userId: currentUser._id,
        resourceType,
        resourceId,
        action: "share",
        details: {
          name: auth.resource?.name,
          sharedWithEmail: emailList,
          extension: auth.resource?.extension,
        },
      });
    }

    const formattedCollaborators = share.collaborators.map((c) => ({
      userId: c.userId.toString(),
      name: c.name,
      email: c.email,
      avatar: c.avatar,
      role: c.role,
      addedAt: c.addedAt,
      isCurrentUser: c.userId.toString() === currentUser._id.toString(),
    }));

    return res.status(200).json({
      message: `${addedCount} collaborator${addedCount === 1 ? "" : "s"} added successfully`,
      collaborators: formattedCollaborators,
    });
  } catch (error) {
    console.error("inviteCollaborator error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to invite collaborator" });
  }
};

/**
 * DELETE /api/share/:resourceType/:resourceId/collaborators/:targetUserId
 * Remove a collaborator from a resource
 */
export const removeCollaborator = async (req, res) => {
  try {
    const { resourceType, resourceId, targetUserId } = req.params;
    const currentUser = req.foundUser;

    const auth = await authorizeAccess({
      user: currentUser,
      action: "share",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const share = await findOrCreateShare(resourceType, resourceId, currentUser._id);

    share.collaborators = share.collaborators.filter(
      (c) => c.userId.toString() !== targetUserId
    );

    await share.save();

    return res.status(200).json({
      message: "Collaborator removed successfully",
      collaborators: share.collaborators.map((c) => ({
        userId: c.userId.toString(),
        name: c.name,
        email: c.email,
        avatar: c.avatar,
        role: c.role,
        addedAt: c.addedAt,
      })),
    });
  } catch (error) {
    console.error("removeCollaborator error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to remove collaborator" });
  }
};

/**
 * PATCH /api/share/:resourceType/:resourceId/collaborators/:targetUserId
 * Update a collaborator's role (viewer vs collaborator)
 */
export const updateCollaboratorRole = async (req, res) => {
  try {
    const { resourceType, resourceId, targetUserId } = req.params;
    const { role } = req.body;
    const currentUser = req.foundUser;

    if (!["viewer", "collaborator"].includes(role)) {
      return res.status(400).json({ error: "Role must be 'viewer' or 'collaborator'" });
    }

    const auth = await authorizeAccess({
      user: currentUser,
      action: "share",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const share = await findOrCreateShare(resourceType, resourceId, currentUser._id);

    const collab = share.collaborators.find(
      (c) => c.userId.toString() === targetUserId
    );

    if (!collab) {
      return res.status(404).json({ error: "Collaborator not found on this resource" });
    }

    collab.role = role;
    await share.save();

    return res.status(200).json({
      message: `Collaborator role updated to ${role}`,
      collaborator: collab,
    });
  } catch (error) {
    console.error("updateCollaboratorRole error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to update collaborator role" });
  }
};

/**
 * PATCH /api/share/:resourceType/:resourceId/link
 * Update Link Settings (Status, Visibility, Expiration, Allow Download, Password Protection)
 */
export const updateLinkSettings = async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params;
    const {
      isEnabled,
      visibility,
      expirationOption,
      allowDownload,
      isPasswordProtected,
      securityKey,
      password,
    } = req.body;
    const currentUser = req.foundUser;

    const auth = await authorizeAccess({
      user: currentUser,
      action: "share",
      resourceType,
      resourceId,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const share = await findOrCreateShare(resourceType, resourceId, currentUser._id);

    if (typeof isEnabled === "boolean") {
      share.linkSettings.isEnabled = isEnabled;
    }

    if (visibility && ["public", "restricted"].includes(visibility)) {
      share.linkSettings.visibility = visibility;
    }

    if (expirationOption !== undefined) {
      share.linkSettings.expiresAt = calculateExpirationDate(expirationOption);
    }

    if (typeof allowDownload === "boolean") {
      share.linkSettings.allowDownload = allowDownload;
    }

    // Password Protection validation and update (supports both securityKey and password field names)
    const rawKey = securityKey !== undefined ? securityKey : password;
    const effectiveKey = typeof rawKey === "string" ? rawKey.trim() : null;

    if (effectiveKey) {
      const salt = await bcrypt.genSalt(10);
      share.linkSettings.passwordHash = await bcrypt.hash(effectiveKey, salt);
      share.linkSettings.isPasswordProtected = true;
    } else if (typeof isPasswordProtected === "boolean") {
      if (isPasswordProtected) {
        if (share.linkSettings.passwordHash) {
          share.linkSettings.isPasswordProtected = true;
        } else {
          return res.status(400).json({
            error: "Please enter and apply a security key to activate password protection.",
          });
        }
      } else {
        share.linkSettings.isPasswordProtected = false;
        share.linkSettings.passwordHash = null;
      }
    }

    await share.save();

    return res.status(200).json({
      message: "Link settings updated successfully",
      linkSettings: {
        isEnabled: share.linkSettings.isEnabled,
        shareToken: share.linkSettings.shareToken,
        visibility: share.linkSettings.visibility,
        expiresAt: share.linkSettings.expiresAt,
        allowDownload: share.linkSettings.allowDownload,
        isPasswordProtected: Boolean(share.linkSettings.isPasswordProtected),
        hasPassword: Boolean(share.linkSettings.passwordHash),
      },
    });
  } catch (error) {
    console.error("updateLinkSettings error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to update link settings" });
  }
};

/**
 * GET /api/share/public/:token
 * Public entrypoint to view shared file or directory metadata
 */
export const getPublicShareInfo = async (req, res) => {
  try {
    const { token } = req.params;
    const { subDirId, ticket } = req.query;
    const isTicketValid = verifyAuthTicket(ticket || req.headers["x-share-ticket"], token);
    const isPasswordVerified = isTicketValid;

    const share = await Share.findOne({ "linkSettings.shareToken": token }).lean();
    if (!share || !share.linkSettings?.isEnabled) {
      return res.status(404).json({ error: "Shared resource not found or link has been disabled" });
    }

    // Expiration check
    if (share.linkSettings.expiresAt && new Date() > new Date(share.linkSettings.expiresAt)) {
      return res.status(410).json({ error: "This share link has expired", code: "EXPIRED" });
    }

    // Fetch root shared resource
    let rootResource = null;
    if (share.resourceType === "file") {
      rootResource = await File.findById(share.resourceId).lean();
    } else if (share.resourceType === "directory") {
      rootResource = await Directory.findById(share.resourceId).lean();
    }

    if (!rootResource || rootResource.isTrashed) {
      return res.status(404).json({ error: "Shared item no longer exists" });
    }

    const owner = await User.findById(share.ownerId).select("name email profile").lean();
    const ownerName = owner?.name || (owner?.email ? owner.email.split("@")[0] : "MeghVault User");

    // If visitor is owner or admin, they never require password
    const isOwnerOrAdmin = Boolean(
      req.foundUser &&
      (req.foundUser._id.toString() === share.ownerId.toString() || req.foundUser.role === "Admin")
    );

    // Password Protection check (never bypass with stored cookies)
    const isPasswordRequired =
      !isOwnerOrAdmin &&
      share.linkSettings.isPasswordProtected &&
      share.linkSettings.passwordHash &&
      !isPasswordVerified;

    if (isPasswordRequired) {
      return res.status(200).json({
        requiresPassword: true,
        resourceName: rootResource.name,
        resourceType: share.resourceType,
        ownerName,
        visibility: share.linkSettings.visibility,
      });
    }

    // Check Restricted access if signed in
    if (share.linkSettings.visibility === "restricted") {
      const currentUser = req.foundUser;
      if (!currentUser) {
        return res.status(401).json({
          error: "This share link is restricted to invited collaborators. Please log in to view.",
          requiresAuth: true,
        });
      }
      const isCollab = share.collaborators.some(
        (c) => c.userId.toString() === currentUser._id.toString()
      );
      const isOwner = share.ownerId.toString() === currentUser._id.toString();
      const isAdmin = currentUser.role === "Admin";
      if (!isCollab && !isOwner && !isAdmin) {
        return res.status(403).json({
          error: "Access denied: you are not listed as a collaborator on this item.",
        });
      }
    }

    const size = toApiByteSize(rootResource.size) ?? "0";

    // If directory, handle navigation (root or subfolder drill-down)
    let directoryContents = null;
    let targetDirectory = rootResource;

    if (share.resourceType === "directory") {
      let currentDirId = rootResource._id.toString();

      if (subDirId && subDirId !== currentDirId) {
        // Validate subfolder ancestry to ensure visitor can only view descendants of shared folder
        const ancestors = await getAncestorDirectoryIds(subDirId);
        if (ancestors.includes(rootResource._id.toString())) {
          const subDir = await Directory.findById(subDirId).lean();
          if (subDir) {
            targetDirectory = subDir;
            currentDirId = subDir._id.toString();
          }
        }
      }

      const [subDirs, subFiles] = await Promise.all([
        Directory.find({ parentDirId: targetDirectory._id, isTrashed: { $ne: true } }).sort({ name: 1 }).lean(),
        File.find({ parentDirId: targetDirectory._id, isTrashed: { $ne: true } }).sort({ name: 1 }).lean(),
      ]);

      const mappedFiles = subFiles.map((f) => {
        return {
          id: f._id.toString(),
          name: f.name,
          extension: f.extension,
          size: toApiByteSize(f.size) ?? "0",
          source: f.source || "meghvault",
          isDirectory: false,
          type: "file",
        };
      });

      const breadcrumbs = await buildDirectoryBreadcrumbs(targetDirectory._id, null, rootResource._id);

      directoryContents = {
        currentDirectory: {
          id: targetDirectory._id.toString(),
          name: targetDirectory.name,
          isRoot: targetDirectory._id.toString() === rootResource._id.toString(),
        },
        directories: subDirs.map((d) => ({
          id: d._id.toString(),
          name: d.name,
          size: toApiByteSize(d.size) ?? "0",
          source: d.source || "meghvault",
          isDirectory: true,
          type: "directory",
        })),
        files: mappedFiles,
        breadcrumbs: breadcrumbs.length > 0 ? breadcrumbs : [{ id: rootResource._id.toString(), name: rootResource.name }],
      };
    }

    const currentUser = req.foundUser;
    let currentUserRole = null;
    if (currentUser) {
      if (currentUser.role === "Admin") {
        currentUserRole = "admin";
      } else if (share.ownerId.toString() === currentUser._id.toString()) {
        currentUserRole = "owner";
      } else {
        const collab = share.collaborators?.find((c) => c.userId?.toString() === currentUser._id.toString());
        currentUserRole = collab?.role || "viewer";
      }
    }

    return res.status(200).json({
      requiresPassword: false,
      currentUserRole,
      isLoggedIn: Boolean(currentUser),
      resource: {
        id: targetDirectory._id.toString(),
        rootId: rootResource._id.toString(),
        name: targetDirectory.name,
        type: share.resourceType,
        extension: targetDirectory.extension || "",
        size: share.resourceType === "directory" ? toApiByteSize(targetDirectory.size) ?? "0" : size,
        source: targetDirectory.source || "meghvault",
        createdAt: targetDirectory.createdAt,
      },
      owner: {
        name: ownerName,
        avatar: owner?.profile || null,
      },
      linkSettings: {
        shareToken: share.linkSettings.shareToken,
        visibility: share.linkSettings.visibility,
        allowDownload: share.linkSettings.allowDownload,
        expiresAt: share.linkSettings.expiresAt,
      },
      directoryContents,
    });
  } catch (error) {
    console.error("getPublicShareInfo error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve shared resource" });
  }
};

/**
 * POST /api/share/public/:token/verify-password
 * Verifies security key for a password-protected link
 */
export const verifyPublicPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ error: "Security key password is required" });
    }

    const share = await Share.findOne({ "linkSettings.shareToken": token });
    if (!share || !share.linkSettings?.isEnabled) {
      return res.status(404).json({ error: "Share link not found or disabled" });
    }

    // Generate short-lived signed auth ticket (valid for 2 minutes)
    const authTicket = generateAuthTicket(token);

    // Clear any persistent cookies so password is never permanently saved
    res.clearCookie(`share_pass_${token}`, getGeneralClearCookieOptions());
    if (share.resourceId) {
      res.clearCookie(`share_pass_res_${share.resourceId.toString()}`, getGeneralClearCookieOptions());
    }

    if (!share.linkSettings.isPasswordProtected || !share.linkSettings.passwordHash) {
      return res.status(200).json({
        message: "No password required for this link",
        verified: true,
        authTicket,
      });
    }

    const isMatch = await bcrypt.compare(password, share.linkSettings.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid security key. Please check and try again." });
    }

    return res.status(200).json({
      message: "Security key verified successfully",
      verified: true,
      authTicket,
    });
  } catch (error) {
    console.error("verifyPublicPassword error:", safeLogError(error));
    return res.status(500).json({ error: "Password verification failed" });
  }
};

/**
 * POST /api/share/:resourceType/:resourceId/unlock
 * Authenticated or direct unlock endpoint for shared files and folders
 */
export const unlockSharedAsset = async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ error: "Security key password is required" });
    }

    const share = await Share.findOne({
      resourceType,
      resourceId,
    });

    if (!share) {
      return res.status(404).json({ error: "Share settings not found for this resource" });
    }

    const token = share.linkSettings?.shareToken;
    // Generate auth ticket tied to resourceId for immediate action execution
    const authTicket = generateAuthTicket(resourceId);

    // Clear any previous persistent cookies
    if (token) {
      res.clearCookie(`share_pass_${token}`, getGeneralClearCookieOptions());
    }
    res.clearCookie(`share_pass_res_${resourceId}`, getGeneralClearCookieOptions());

    if (!share.linkSettings?.isPasswordProtected || !share.linkSettings?.passwordHash) {
      return res.status(200).json({
        message: "No password required for this item",
        verified: true,
        authTicket,
      });
    }

    const isMatch = await bcrypt.compare(password, share.linkSettings.passwordHash);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid security key. Please check and try again." });
    }

    return res.status(200).json({
      message: "Security key verified successfully",
      verified: true,
      authTicket,
    });
  } catch (error) {
    console.error("unlockSharedAsset error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to unlock shared item" });
  }
};

/**
 * GET /api/share/public/:token/stream
 * GET /api/share/public/:token/stream/:fileId
 * Public streaming or download of shared file or file within shared directory
 */
export const streamPublicFile = async (req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  try {
    const { token, fileId } = req.params;
    const queryFileId = req.query.fileId || fileId;
    const ticket = req.query.ticket || req.headers["x-share-ticket"];
    const isDownload = req.query.action === "download";
    const isTicketValid = verifyAuthTicket(ticket, token);
    const isPasswordVerified = isTicketValid;

    const share = await Share.findOne({ "linkSettings.shareToken": token }).lean();
    if (!share || !share.linkSettings?.isEnabled) {
      return res.status(404).json({ error: "Share link not found or inactive" });
    }

    // Resolve target file
    let targetFileId = null;

    if (share.resourceType === "file") {
      targetFileId = share.resourceId;
    } else if (share.resourceType === "directory") {
      if (!queryFileId) {
        return res.status(400).json({ error: "File ID is required to access files in a shared folder" });
      }

      // Verify file belongs inside this shared directory hierarchy
      const candidateFile = await File.findById(queryFileId).lean();
      if (!candidateFile) {
        return res.status(404).json({ error: "Requested file not found" });
      }

      const fileParentId = candidateFile.parentDirId?.toString();
      const sharedDirId = share.resourceId.toString();

      if (fileParentId !== sharedDirId) {
        const ancestors = await getAncestorDirectoryIds(fileParentId);
        if (!ancestors.includes(sharedDirId)) {
          return res.status(403).json({ error: "File is not part of this shared folder" });
        }
      }

      targetFileId = candidateFile._id;
    }

    const auth = await authorizeAccess({
      user: req.foundUser || null,
      action: isDownload ? "download" : "read",
      resourceType: "file",
      resourceId: targetFileId,
      options: {
        shareToken: token,
        passwordVerified: isPasswordVerified,
      },
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ error: auth.message });
    }

    const fileData = auth.resource;
    if (fileData.storageKey) return deliverMedia(req, res, fileData, isDownload);
    const ext = fileData.extension?.startsWith(".") ? fileData.extension : `.${fileData.extension || ""}`;
    const fullFileName = `${fileData._id}${ext}`;
    const storageDir = getStorageDirectory();
    let filePath = path.join(storageDir, fullFileName);

    if (!fs.existsSync(filePath)) {
      const altPath = path.join(storageDir, `${fileData._id}`);
      if (fs.existsSync(altPath)) {
        filePath = altPath;
      } else {
        return res.status(404).json({ error: "Physical file missing on server" });
      }
    }

    const handleFileError = (err) => {
      if (!err || res.headersSent) return;
      if (err.code === "ENOENT") {
        return res.status(404).json({ error: "File missing on storage server" });
      }
      next(err);
    };

    if (isDownload) {
      return res.download(filePath, fileData.name, handleFileError);
    }

    res.set(diskMediaHeaders(filePath, fileData.name));
    return res.sendFile(filePath, handleFileError);
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/share/public/:token/download
 * Public download of an entire shared folder as a streaming zip archive
 */
export const downloadPublicSharedFolder = async (req, res, next) => {
  try {
    const { token } = req.params;
    const share = await Share.findOne({ "linkSettings.shareToken": token }).lean();
    if (!share || !share.linkSettings?.isEnabled) {
      return res.status(404).json({ error: "Share link not found or inactive" });
    }
    if (share.resourceType !== "directory") {
      return res.status(400).json({ error: "Shared item is not a directory" });
    }
    const requestedDirectoryId = req.query.directoryId?.toString();
    let targetDirectoryId = share.resourceId.toString();
    if (requestedDirectoryId) {
      if (!mongoose.Types.ObjectId.isValid(requestedDirectoryId)) {
        return res.status(400).json({ error: "Invalid folder ID" });
      }
      const targetDirectory = await Directory.findById(requestedDirectoryId).select("_id isTrashed").lean();
      if (!targetDirectory || targetDirectory.isTrashed) {
        return res.status(404).json({ error: "Folder not found" });
      }
      const ancestry = await getAncestorDirectoryIds(targetDirectory._id);
      if (!ancestry.includes(share.resourceId.toString())) {
        return res.status(403).json({ error: "Folder is not part of this shared link" });
      }
      targetDirectoryId = targetDirectory._id.toString();
    }
    req.params.id = targetDirectoryId;
    (req as typeof req & { publicShareToken?: string }).publicShareToken = token;
    return downloadDirById(req, res, next);
  } catch (err) {
    next(err);
  }
};

/**
 * GET /api/share/shared-with-me
 * Retrieve all files and folders shared with the currently authenticated user
 */
export const getSharedWithMe = async (req, res) => {
  try {
    const currentUser = req.foundUser;
    const userIdStr = currentUser._id.toString();

    // Find all shares where current user is a collaborator
    const shares = await Share.find({
      "collaborators.userId": currentUser._id,
    }).lean();

    const fileIds = [];
    const dirIds = [];
    const shareMap = new Map();

    for (const s of shares) {
      const collab = s.collaborators.find((c) => c.userId.toString() === userIdStr);
      const role = collab?.role || "viewer";
      const key = `${s.resourceType}_${s.resourceId.toString()}`;
      const isPasswordProtected = Boolean(
        s.linkSettings?.isPasswordProtected && s.linkSettings?.passwordHash
      );
      const token = s.linkSettings?.shareToken;
      // Password protection is never saved across visits/actions; collaborator must enter password every time
      const isUnlocked = !isPasswordProtected;

      shareMap.set(key, {
        role,
        shareId: s._id.toString(),
        addedAt: collab?.addedAt,
        isPasswordProtected,
        isUnlocked,
        shareToken: token || null,
      });

      if (s.resourceType === "file") {
        fileIds.push(s.resourceId);
      } else if (s.resourceType === "directory") {
        dirIds.push(s.resourceId);
      }
    }

    const [files, directories] = await Promise.all([
      File.find({ _id: { $in: fileIds }, isTrashed: { $ne: true } }).populate<{ userId: UserRecord }>("userId", "name email profile").lean(),
      Directory.find({ _id: { $in: dirIds }, isTrashed: { $ne: true } }).populate<{ userId: UserRecord }>("userId", "name email profile").lean(),
    ]);

    const formattedFiles = files.map((f) => {
      const meta = shareMap.get(`file_${f._id.toString()}`);
      return {
        id: f._id.toString(),
        name: f.name,
        size: toApiByteSize(f.size) ?? "0",
        extension: f.extension || "",
        createdAt: f.createdAt,
        updatedAt: f.updatedAt,
        isDirectory: false,
        type: "file",
        source: f.source || "meghvault",
        role: meta?.role || "viewer",
        sharedAt: meta?.addedAt || f.createdAt,
        isPasswordProtected: Boolean(meta?.isPasswordProtected),
        isUnlocked: Boolean(meta?.isUnlocked),
        shareToken: meta?.shareToken || null,
        owner: {
          id: f.userId?._id?.toString() || "",
          name: f.userId?.name || (f.userId?.email ? f.userId.email.split("@")[0] : "Owner"),
          email: f.userId?.email || "",
          avatar: f.userId?.profile || null,
        },
      };
    });

    const formattedDirs = directories.map((d) => {
      const meta = shareMap.get(`directory_${d._id.toString()}`);
      return {
        id: d._id.toString(),
        name: d.name,
        size: toApiByteSize(d.size) ?? "0",
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        source: d.source || "meghvault",
        isDirectory: true,
        type: "directory",
        role: meta?.role || "viewer",
        sharedAt: meta?.addedAt || d.createdAt,
        isPasswordProtected: Boolean(meta?.isPasswordProtected),
        isUnlocked: Boolean(meta?.isUnlocked),
        shareToken: meta?.shareToken || null,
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
    console.error("getSharedWithMe error:", safeLogError(error));
    return res.status(500).json({ error: "Failed to retrieve shared items" });
  }
};

/**
 * POST /api/share/:resourceType/:resourceId/import-to-root
 * Allows an Editor (or Owner/Admin) to import a shared file or directory into their personal root folder
 */
export const importAssetToRoot = async (req, res) => {
  try {
    const { resourceType, resourceId } = req.params;
    const currentUser = req.foundUser;

    // Check authorization: Must have read access
    const auth = await authorizeAccess({
      user: currentUser,
      action: "read",
      resourceType,
      resourceId,
      options: {
        ticket: req.query.ticket || req.headers["x-share-ticket"],
      },
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({
        error: auth.message || "Access denied",
        requiresPassword: Boolean(auth.requiresPassword),
        shareToken: auth.shareToken || null,
      });
    }

    // Role check: Only Collaborators (Editor/Viewer), Owner, or Admin can import to root
    const canImport =
      auth.role === "collaborator" ||
      auth.role === "viewer" ||
      auth.role === "owner" ||
      auth.role === "admin" ||
      (auth.role === "public_link" && auth.allowDownload === true);

    if (!canImport) {
      return res.status(403).json({
        error: "Permission denied. Only authorized collaborators can import this asset to their root folder.",
      });
    }

    const userRootDirId = currentUser.rootDirId;
    if (!userRootDirId) {
      return res.status(400).json({ error: "User root directory ID is not configured" });
    }

    const storageDir = getStorageDirectory();

    if (resourceType === "file") {
      const sourceFile = auth.resource;
      const extension = sourceFile.extension
        ? sourceFile.extension.startsWith(".") ? sourceFile.extension : `.${sourceFile.extension}`
        : "";
      const pathWithExtension = path.join(storageDir, `${sourceFile._id}${extension}`);
      const pathWithoutExtension = path.join(storageDir, sourceFile._id.toString());
      const srcPath = fs.existsSync(pathWithExtension) ? pathWithExtension : pathWithoutExtension;

      if (!sourceFile.storageKey && !fs.existsSync(srcPath)) {
        return res.status(404).json({ error: "Source physical file not found on storage" });
      }

      const newFileId = new mongoose.Types.ObjectId();
      const destPath = path.join(storageDir, `${newFileId}${extension}`);
      const source = sourceFile.source || "meghvault";

      try {
        const importedFile = await copyFileWithQuota(srcPath, destPath, {
          _id: newFileId,
          name: sourceFile.name,
          extension: sourceFile.extension || "",
          size: sourceFile.size ?? 0n,
          userId: currentUser._id,
          parentDirId: userRootDirId,
          source,
        }, getUserUploadLimit(currentUser));

        logActivity({
          userId: currentUser._id,
          resourceType: "file",
          resourceId: importedFile._id,
          action: "import",
          details: {
            name: importedFile.name,
            extension: importedFile.extension || "",
            source,
          },
        });

        return res.status(200).json({
          message: `"${sourceFile.name}" imported to your root folder successfully`,
          file: {
            id: importedFile._id.toString(),
            name: importedFile.name,
            extension: importedFile.extension,
            isDirectory: false,
            type: "file",
          },
        });
      } catch (error) {
        await fs.promises.unlink(destPath).catch(() => undefined);
        throw error;
      }
    } else if (resourceType === "directory") {
      const sourceDir = auth.resource;
      const newRootDirId = new mongoose.Types.ObjectId();
      const source = sourceDir.source || "meghvault";
      const createdDirectoryIds: mongoose.Types.ObjectId[] = [];
      const createdFileIds: mongoose.Types.ObjectId[] = [];
      const copiedFilePaths: string[] = [];

      const importedDir = await Directory.create({
        _id: newRootDirId,
        name: sourceDir.name,
        userId: currentUser._id,
        parentDirId: userRootDirId,
        source,
        ...(sourceDir.color ? { color: sourceDir.color } : {}),
      });
      createdDirectoryIds.push(importedDir._id);

      async function copyFolderRecursive(srcDirId, destParentDirId, userId) {
        const childFiles = await File.find({ parentDirId: srcDirId, isTrashed: { $ne: true } }).lean();
        for (const file of childFiles) {
          const extension = file.extension
            ? file.extension.startsWith(".") ? file.extension : `.${file.extension}`
            : "";
          const sourcePathWithExtension = path.join(storageDir, `${file._id}${extension}`);
          const sourcePathWithoutExtension = path.join(storageDir, file._id.toString());
          const sourcePath = fs.existsSync(sourcePathWithExtension)
            ? sourcePathWithExtension
            : fs.existsSync(sourcePathWithoutExtension)
              ? sourcePathWithoutExtension
              : file.storageKey ? sourcePathWithExtension : null;

          if (!sourcePath) {
            const error = new Error(`The file “${file.name}” is missing from storage, so the folder could not be imported.`);
            Object.assign(error, { code: "SOURCE_FILE_MISSING" });
            throw error;
          }

          const newFileId = new mongoose.Types.ObjectId();
          const destinationPath = path.join(storageDir, `${newFileId}${extension}`);
          copiedFilePaths.push(destinationPath);

          const importedFile = await copyFileWithQuota(sourcePath, destinationPath, {
            _id: newFileId,
            name: file.name,
            extension: file.extension || "",
            size: file.size ?? 0n,
            userId,
            parentDirId: destParentDirId,
            source: file.source || "meghvault",
          }, getUserUploadLimit(currentUser));
          createdFileIds.push(importedFile._id);
        }

        const childDirectories = await Directory.find({ parentDirId: srcDirId, isTrashed: { $ne: true } }).lean();
        for (const directory of childDirectories) {
          const newDirectoryId = new mongoose.Types.ObjectId();
          const importedDirectory = await Directory.create({
            _id: newDirectoryId,
            name: directory.name,
            userId,
            parentDirId: destParentDirId,
            source: directory.source || "meghvault",
            ...(directory.color ? { color: directory.color } : {}),
          });
          createdDirectoryIds.push(importedDirectory._id);
          await copyFolderRecursive(directory._id, newDirectoryId, userId);
        }
      }

      try {
        await copyFolderRecursive(sourceDir._id, newRootDirId, currentUser._id);
      } catch (error) {
        await Promise.allSettled([
          File.deleteMany({ _id: { $in: createdFileIds } }),
          Directory.deleteMany({ _id: { $in: createdDirectoryIds } }),
          ...copiedFilePaths.map((filePath) => fs.promises.unlink(filePath)),
        ]);
        if (error?.code === "SOURCE_FILE_MISSING") {
          return res.status(404).json({ error: error.message });
        }
        throw error;
      }

      logActivity({
        userId: currentUser._id,
        resourceType: "directory",
        resourceId: importedDir._id,
        action: "import",
        details: { name: importedDir.name, source },
      });

      return res.status(200).json({
        message: `Folder "${sourceDir.name}" and all its contents imported to your root folder successfully`,
        directory: {
          id: importedDir._id.toString(),
          name: importedDir.name,
          isDirectory: true,
          type: "directory",
        },
      });
    } else {
      return res.status(400).json({ error: "Invalid resource type" });
    }
  } catch (error) {
    console.error("importAssetToRoot error:", safeLogError(error));
    return res.status(error instanceof UploadError ? error.status : 500).json({ error: error instanceof UploadError ? error.message : "Failed to import asset into root folder" });
  }
};
