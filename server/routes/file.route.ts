import { fileUploadRateLimiter, mutationProtection } from "../middlewares/rateLimit.middleware.js";
import { fileUploadThrottler, heavyMutationThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";

import { validateUploadHeaders } from "../utils/uploadLimit.util.js";
import express from "express";
import { createRateLimiter } from "../middlewares/rateLimit.middleware.js";
import uploadRoutes from "./uploads.route.js";
import validateIdMiddleware from "../middlewares/validateId.middleware.js";
import {
  deleteFileById,
  fileUploaderByDirId,
  getFileById,
  rootDirFileUploader,
  updateFileById,
} from "../controller/file.controller.js";
import { moveFileRoute } from "../controller/move.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { fileIdParamValidator, uploadFileParamValidator, updateFileValidator, moveFileValidator } from "../validators/file.validator.js";

const router = express.Router();
router.use("/uploads", uploadRoutes);
router.use(mutationProtection);

router.param("parentDirId", validateIdMiddleware);
router.param("id", validateIdMiddleware);

// Create / Upload Files In Root (Surgically throttled for concurrent stream I/O + rate-limited)
router.post(
  "/",
  validateUploadHeaders,
  fileUploadRateLimiter,
  fileUploadThrottler,
  trackThrottledWork(rootDirFileUploader)
);

// Create / Upload Files In Parent Directory (Surgically throttled for concurrent stream I/O + rate-limited)
router.post(
  "/:parentDirId",
  validateUploadHeaders,
  fileUploadRateLimiter,
  fileUploadThrottler,
  validate(uploadFileParamValidator),
  trackThrottledWork(fileUploaderByDirId)
);

// Read = Passed
const thumbnailRateLimiter = createRateLimiter({ name: "thumbnail", windowMs: 60_000, max: 180, message: "Too many previews. Please retry shortly." });
router.get("/:id/thumbnail", validate(fileIdParamValidator), thumbnailRateLimiter, (req, res, next) => {
  (req as any).thumbnailRequest = true;
  return getFileById(req, res, next);
});
// Dynamic-Routing (Supports ID only, ID with filename, or stream paths)
router.get("/:id", validate(fileIdParamValidator), getFileById);
router.get("/:id/:filename", validate(fileIdParamValidator), getFileById);
router.get("/stream/:id/:filename", validate(fileIdParamValidator), getFileById);

// Move File
router.patch("/:id/move", validate(moveFileValidator), heavyMutationThrottler, trackThrottledWork(moveFileRoute));

// Update / Rename = Passed
router.patch("/:id", validate(updateFileValidator), updateFileById);

// Delete = Passed
router.delete("/:id", validate(fileIdParamValidator), heavyMutationThrottler, trackThrottledWork(deleteFileById));

export default router;
