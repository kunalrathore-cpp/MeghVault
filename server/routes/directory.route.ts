import { heavyMutationThrottler, metadataReadThrottler, trackThrottledWork, zipCompressionThrottler } from "../middlewares/throttler.middleware.js";

import express from "express";
import { folderTreeValidator } from "../validators/move.validator.js";
import validateIdMiddleware from "../middlewares/validateId.middleware.js";
import {
  createDirByParentDirId,
  createDirInRoot,
  deleteDirById,
  downloadDirById,
  getDirById,
  getRootDir,
  renameDirById,
  updateDirectoryColorById,
} from "../controller/directory.controller.js";
import {
  moveDirectoryRoute,
  getFolderTree,
} from "../controller/move.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { dirIdParamValidator, parentDirIdParamValidator, renameDirValidator, updateDirectoryColorValidator, moveDirValidator, createDirValidator } from "../validators/directory.validator.js";
import { zipExportRateLimiter } from "../middlewares/rateLimit.middleware.js";

const router = express.Router();

router.param("parentDirId", validateIdMiddleware);
router.param("id", validateIdMiddleware);

// Get Folder Hierarchy Tree (for move destination picker)
router.get("/tree", validate(folderTreeValidator), metadataReadThrottler, trackThrottledWork(getFolderTree));

// Serving Root Directory Files / Read = Passed
router.get("/", getRootDir);

// Download Directory as Zip Stream (Surgically throttled for CPU zlib compression + rate-limited)
router.get(
  "/:id/download",
  zipExportRateLimiter,
  zipCompressionThrottler,
  validate(dirIdParamValidator),
  trackThrottledWork(downloadDirById)
);

// Serving Directory Files / Read = Passed
router.get("/:id", validate(dirIdParamValidator), getDirById);

// Creating Directory In Root = Passed
router.post("/", validate(createDirValidator), createDirInRoot);

// Creating Directory With ParentDirId = Passed
router.post(
  "/:parentDirId",
  validate(parentDirIdParamValidator),
  validate(createDirValidator),
  createDirByParentDirId
);

// Move Directory
router.patch("/:id/move", validate(moveDirValidator), heavyMutationThrottler, trackThrottledWork(moveDirectoryRoute));

// Update the persisted folder icon palette value
router.patch("/:id/color", validate(updateDirectoryColorValidator), updateDirectoryColorById);

// Rename Directory = Passed
router.patch("/:id", validate(renameDirValidator), renameDirById);

// Delete Directory = Passed
router.delete("/:id", validate(dirIdParamValidator), heavyMutationThrottler, trackThrottledWork(deleteDirById));

export default router;
