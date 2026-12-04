import { integrationRateLimiter, mutationProtection, oauthRateLimiter, providerReadRateLimiter } from "../../../middlewares/rateLimit.middleware.js";
import { bulkImportThrottler, trackThrottledWork } from "../../../middlewares/throttler.middleware.js";
import { requireImportsEnabled } from "../../../middlewares/importAvailability.middleware.js";
import express from "express";
import checkAuth from "../../../middlewares/auth.middleware.js";
import {
  getAuthUrlHandler,
  callbackHandler,
  getStatusHandler,
  listFilesHandler,
  importItemsHandler,
  disconnectHandler,
} from "../../../controller/integrations/google-drive/googleDrive.controller.js";
import { validate } from "../../../middlewares/validate.middleware.js";
import { googleDriveImportValidator, googleDriveListValidator } from "../../../validators/integrations/integration.validator.js";
import { oauthCallbackValidator } from "../../../validators/auth.validator.js";

const router = express.Router();
router.use((req,res,next) => /^\/callback\/?$/i.test(req.path) ? oauthRateLimiter(req,res,next) : next());

// Callback endpoint (does not require checkAuth middleware because it runs in OAuth redirect popup)
router.get("/callback", validate(oauthCallbackValidator), callbackHandler);

// Protected endpoints requiring MeghVault authentication
router.get("/auth-url", checkAuth, oauthRateLimiter, mutationProtection, requireImportsEnabled("google-drive"), getAuthUrlHandler);
router.get("/status", checkAuth, providerReadRateLimiter, mutationProtection, getStatusHandler);
router.get("/files", checkAuth, providerReadRateLimiter, mutationProtection, requireImportsEnabled("google-drive"), validate(googleDriveListValidator), listFilesHandler);
router.post(
  "/import",
  checkAuth, mutationProtection,
  requireImportsEnabled("google-drive"),
  integrationRateLimiter,
  bulkImportThrottler,
  validate(googleDriveImportValidator),
  trackThrottledWork(importItemsHandler)
);
router.post("/disconnect", checkAuth, mutationProtection, disconnectHandler);

export default router;
