import { heavyMutationThrottler, metadataReadThrottler, trackThrottledWork, zipCompressionThrottler } from "../middlewares/throttler.middleware.js";
import { zipExportRateLimiter } from "../middlewares/rateLimit.middleware.js";

import express from "express";
import {
  moveItem,
  bulkMoveItems,
  downloadBulkItems,
  getFolderTree,
} from "../controller/move.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { moveItemValidator, bulkMoveValidator, downloadBulkValidator, folderTreeValidator } from "../validators/move.validator.js";

const router = express.Router();

// Bulk move endpoint: POST /api/items/bulk-move
router.post("/bulk-move", validate(bulkMoveValidator), heavyMutationThrottler, trackThrottledWork(bulkMoveItems));

// Unified move endpoint: PATCH /api/items/move
router.patch("/move", validate(moveItemValidator), heavyMutationThrottler, trackThrottledWork(moveItem));

// Bulk download zip stream endpoint: GET /api/items/download-zip
router.get("/download-zip", validate(downloadBulkValidator), zipExportRateLimiter, zipCompressionThrottler, trackThrottledWork(downloadBulkItems));

// Folder hierarchy tree endpoint: GET /api/items/folder-tree
router.get("/folder-tree", validate(folderTreeValidator), metadataReadThrottler, trackThrottledWork(getFolderTree));

export default router;
