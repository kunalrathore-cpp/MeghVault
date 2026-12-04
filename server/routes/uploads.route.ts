import express from "express";
import { initiateUpload, completeUpload, abortUpload, uploadStatus, uploadPartPermissions } from "../services/directUpload.service.js";
import { objectStorageEnabled } from "../services/objectStorage.service.js";
import { fileUploadRateLimiter, uploadControlRateLimiter, uploadAbortRateLimiter } from "../middlewares/rateLimit.middleware.js";
import { uploadCompletionThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";
import { UploadError } from "../utils/uploadLimit.util.js";

const router = express.Router();
const handler = (action: (req: any) => Promise<unknown>) => trackThrottledWork(async (req, res, next) => {
  try {
    if (!objectStorageEnabled()) return res.status(503).json({ error: "Object storage is not configured." });
    res.set("Cache-Control", "no-store").json(await action(req));
  } catch (error) {
    if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
    console.error("Direct upload operation failed:", error);
    res.status(503).json({ error: "File storage is temporarily unavailable. Please retry." });
  }
});
router.post("/initiate", fileUploadRateLimiter, handler((req) => initiateUpload(req.foundUser, req.body)));
router.post("/:sessionId/parts", uploadControlRateLimiter, handler((req) => uploadPartPermissions(req.foundUser, req.params.sessionId)));
router.post("/:sessionId/complete", uploadControlRateLimiter, uploadCompletionThrottler, handler((req) => completeUpload(req.foundUser, req.params.sessionId)));
router.post("/:sessionId/abort", uploadAbortRateLimiter, handler((req) => abortUpload(req.foundUser, req.params.sessionId)));
router.get("/:sessionId", uploadControlRateLimiter, handler((req) => uploadStatus(req.foundUser, req.params.sessionId)));
export default router;
