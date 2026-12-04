import { safeLogError } from "../utils/safeLogError.util.js";
import { getThumbnail } from "../services/thumbnail.service.js";
import mongoose from "mongoose";
import { hasUnchangedExtension } from "../utils/fileRename.util.js";
import { authenticatedMediaUrl, deliverMedia, diskMediaHeaders } from "../services/mediaDelivery.service.js";
import { rm } from "node:fs/promises";
import { receiveUpload, sendUploadError, UploadError } from "../utils/uploadLimit.util.js";
import { getUserUploadLimit } from "../utils/uploadLimit.util.js";
import { storeFileWithQuota } from "../services/storageQuota.service.js";
import path from "path";
import Directory from "../models/directory.model.js";
import File from "../models/file.model.js";
import Share from "../models/share.model.js";
import Starred from "../models/starred.model.js";
import { getStorageDirectory, getPhysicalFilePath, deletePhysicalFile } from "../utils/storagePath.util.js";
import { authorizeAccess } from "../utils/authorizeAccess.util.js";
import { deleteResourceActivities } from "../utils/deleteResourceActivities.util.js";
import { logActivity } from "../utils/logActivity.util.js";

async function uploadToDirectory(req, res, root: boolean) {
  let filePath: string | undefined;
  let received = false;
  const id = new mongoose.Types.ObjectId();
  try {
    const foundUser = req.foundUser;
    let ownerId = foundUser._id;
    const parentDirId = root ? foundUser.rootDirId : req.params.parentDirId;
    if (root) {
      const parent = await Directory.findOne({ _id: parentDirId, userId: foundUser._id, isTrashed: { $ne: true } }).lean();
      if (!parent) throw new UploadError(404, "Root directory not found.");
    } else {
      const auth = await authorizeAccess({ user: foundUser, action: "write", resourceType: "directory", resourceId: parentDirId });
      if (!auth.allowed) throw new UploadError(auth.status || 403, auth.message || "Directory write access denied.");
      ownerId = auth.resource.userId;
    }
    const filename = req.header("filename") || "untitled";
    if (filename.length > 255 || /[<>:"/\\|?*\x00-\x1f]/.test(filename)) throw new UploadError(400, "Invalid file name.");
    const extension = path.extname(filename);
    filePath = path.join(getStorageDirectory(), String(id) + extension);
    const expected = req.header("x-file-size") ?? req.header("content-length");
    await storeFileWithQuota({ _id: id, parentDirId, userId: ownerId, extension, name: filename }, getUserUploadLimit(foundUser), expected === undefined ? undefined : Number(expected), async (quotaGuard) => {
      const size = await receiveUpload(req, res, filePath!, quotaGuard);
      received = true;
      return size;
    });
    logActivity({ userId: foundUser._id, resourceType: "file", resourceId: id, action: "upload", details: { name: filename, extension } });
    return res.status(201).json({ message: "File Uploaded Successfully", fileId: id });
  } catch (error) {
    if (received && filePath) {
      await rm(filePath, { force: true }).catch((cleanupError) => console.error("Upload cleanup failed:", safeLogError(cleanupError)));
      await File.deleteOne({ _id: id }).catch((cleanupError) => console.error("Upload rollback failed:", safeLogError(cleanupError)));
    }
    if (!(error instanceof UploadError)) console.error("File upload failed:", safeLogError(error));
    sendUploadError(req, res, error);
  }
}

export const rootDirFileUploader = (req, res) => uploadToDirectory(req, res, true);
export const fileUploaderByDirId = (req, res) => uploadToDirectory(req, res, false);

export const getFileById = async (req, res, next) => {
  if (req.thumbnailRequest) res.set("Cache-Control", "no-store");
  const _id = req.params.id;
  const foundUser = req.foundUser;
  const isDownload = req.query.action === "download";
  try {
    // 1. ReBAC Evaluation: Admin, Owner, Direct Collaborator, or Parent Folder Inherited Access
    const auth = await authorizeAccess({
      user: foundUser,
      action: isDownload ? "download" : "read",
      resourceType: "file",
      resourceId: _id,
      options: {
        cookies: req.signedCookies,
        ticket: req.query.ticket || req.headers["x-share-ticket"],
      },
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({
        error: auth.message,
        requiresPassword: Boolean(auth.requiresPassword),
        shareToken: auth.shareToken || null,
      });
    }

    const fileData = auth.resource;

    if (req.thumbnailRequest) {
      // Authorize before evaluating validators or returning cached media.
      res.set({ "Cache-Control": "private, max-age=60, must-revalidate", "Vary": "Origin, Cookie", "X-Content-Type-Options": "nosniff" });
      const thumbnail = await getThumbnail(fileData, req.headers["if-none-match"]);
      if (!thumbnail) return res.set("Cache-Control", "no-store").status(404).end();
      res.set("ETag", thumbnail.etag);
      if (thumbnail.unchanged) return res.status(304).end();
      return res.type("image/webp").send(thumbnail.body);
    }

    if (fileData.storageKey) {
      if (foundUser?._id && req.method !== "HEAD" && !req.headers.range && !req.headers["x-meghvault-media-gateway"]) {
        logActivity({ userId: foundUser._id, resourceType: "file", resourceId: fileData._id, action: isDownload ? "download" : "view", details: { name: fileData.name, extension: fileData.extension, source: fileData.source } });
      }
      return deliverMedia(req, res, fileData, isDownload);
    }

    // 2. Normalize extension format and locate file in storage directory
    const filePath = getPhysicalFilePath(_id, fileData.extension);
    if (!filePath) return res.status(404).json({ error: "File missing on storage server" });
    if (req.query.accessUrl === "true") {
      return res.set("Cache-Control", "no-store").json({ url: authenticatedMediaUrl(req.originalUrl, fileData.name), expiresIn: null });
    }

    // 3. Centralized handler for streaming aborts, missing files, and client disconnects
    const handleFileError = (err) => {
      if (!err) return;

      // Safe to ignore: browser aborted/seeked video stream or closed connection
      if (
        res.headersSent ||
        req.destroyed ||
        res.writableEnded ||
        err.code === "ECONNABORTED" ||
        err.code === "ECANCELED"
      ) {
        return;
      }

      // Record exists in DB, but the file is missing on the disk
      if (err.code === "ENOENT") {
        return res
          .status(404)
          .json({ error: "File missing on storage server" });
      }
      next(err);
    };

    // 4. Download mode
    if (req.query.action === "download") {
      if (foundUser?._id) {
        logActivity({
          userId: foundUser._id,
          resourceType: "file",
          resourceId: fileData._id,
          action: "download",
          details: {
            name: fileData.name,
            extension: fileData.extension,
            source: fileData.source,
          },
        });
      }
      return res.download(filePath, fileData.name, handleFileError);
    }

    // 5. Preview / streaming mode
    if (foundUser?._id) {
      logActivity({
        userId: foundUser._id,
        resourceType: "file",
        resourceId: fileData._id,
        action: "view",
        details: {
          name: fileData.name,
          extension: fileData.extension,
          source: fileData.source,
        },
      });
    }
    const streamFilename = req.params.filename || req.query.streamFilename || fileData.name;
    res.set(diskMediaHeaders(filePath, streamFilename, isDownload));
    res.sendFile(filePath, handleFileError);
  } catch (error) {
    next(error);
  }
};

export const updateFileById = async (req, res) => {
  const _id = req.params.id;
  const newFilename = req.body.newFilename;
  const foundUser = req.foundUser;
  try {
    const auth = await authorizeAccess({
      user: foundUser,
      action: "write",
      resourceType: "file",
      resourceId: _id,
      options: {
        cookies: req.signedCookies,
        ticket: req.query.ticket || req.headers["x-share-ticket"],
      },
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({
        error: auth.message,
        requiresPassword: Boolean(auth.requiresPassword),
        shareToken: auth.shareToken || null,
      });
    }

    const previousName = auth.resource?.name || "";
    if (!hasUnchangedExtension(previousName, newFilename, auth.resource.extension)) {
      return res.status(400).json({ code: "FILE_EXTENSION_LOCKED", error: "The file extension cannot be changed. Rename only the file name." });
    }
    await File.updateOne({ _id }, { name: newFilename });

    logActivity({
      userId: foundUser._id,
      resourceType: "file",
      resourceId: _id,
      action: "rename",
      details: {
        name: newFilename,
        previousName,
        extension: auth.resource?.extension,
        source: auth.resource?.source,
      },
    });

    res.json({ message: "File Renamed Successfully" });
  } catch (err) {
    console.error(safeLogError(err));
    res.status(404).json({ message: "Error Occurred" });
  }
};

export const deleteFileById = async (req, res, next) => {
  const _id = req.params.id;
  const foundUser = req.foundUser;
  try {
    const auth = await authorizeAccess({
      user: foundUser,
      action: "delete",
      resourceType: "file",
      resourceId: _id,
    });

    if (!auth.allowed) {
      return res.status(auth.status || 403).json({ message: auth.message });
    }

    const fileData = auth.resource;

    // 1. Delete physical file from storage using robust multi-path & prefix cleanup
    await deletePhysicalFile(_id, fileData.extension);

    // Clear the activity feed for every user who accessed this file.
    await deleteResourceActivities({ fileIds: [fileData._id] });

    // 2. Delete file document from MongoDB
    await File.deleteOne({ _id });

    // 3. Delete any associated share record
    await Share.deleteOne({ resourceType: "file", resourceId: _id }).catch(() => {});

    // 4. Delete any associated starred records
    await Starred.deleteMany({ resourceType: "file", resourceId: _id }).catch(() => {});

    return res.status(200).json({ message: "File Deleted Successfully" });
  } catch (err) {
    console.error("Error deleting file:", safeLogError(err));
    return res.status(500).json({ message: err.message || "Failed to delete file" });
  }
};
