import { heavyMutationThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";

import express from "express";
import {
  getTrash,
  moveToTrash,
  restoreFromTrash,
  permanentlyDelete,
  emptyTrash,
} from "../controller/trash.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { trashItemParamValidator } from "../validators/trash.validator.js";

const router = express.Router();

// Delete forever all trashed items
router.delete("/empty", heavyMutationThrottler, trackThrottledWork(emptyTrash));

// Get all directly trashed items for the current user
router.get("/", getTrash);

// Move item to trash (soft delete)
router.post(
  "/:resourceType/:id",
  validate(trashItemParamValidator),
  heavyMutationThrottler, trackThrottledWork(moveToTrash)
);

// Restore item from trash
router.post(
  "/:resourceType/:id/restore",
  validate(trashItemParamValidator),
  heavyMutationThrottler, trackThrottledWork(restoreFromTrash)
);

// Permanently delete a single item from trash
router.delete(
  "/:resourceType/:id",
  validate(trashItemParamValidator),
  heavyMutationThrottler, trackThrottledWork(permanentlyDelete)
);

export default router;
