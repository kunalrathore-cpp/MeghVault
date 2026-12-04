import { integrationRateLimiter, mutationProtection, oauthRateLimiter, providerReadRateLimiter } from "../../../middlewares/rateLimit.middleware.js";
import { bulkImportThrottler, trackThrottledWork } from "../../../middlewares/throttler.middleware.js";
import { requireImportsEnabled } from "../../../middlewares/importAvailability.middleware.js";
import express from "express";
import checkAuth from "../../../middlewares/auth.middleware.js";
import {
  getAuthUrlHandler,
  callbackHandler,
  getStatusHandler,
  listAlbumsHandler,
  listMediaItemsHandler,
  importItemsHandler,
  disconnectHandler,
  createPickerSessionHandler,
  getPickerSessionStatusHandler,
  getPickerSessionItemsHandler,
} from "../../../controller/integrations/google-photos/googlePhotos.controller.js";
import { validate } from "../../../middlewares/validate.middleware.js";
import { googlePhotosImportValidator, googlePhotosPickerSessionValidator, googlePhotosAlbumsValidator, googlePhotosMediaValidator } from "../../../validators/integrations/integration.validator.js";
import { oauthCallbackValidator } from "../../../validators/auth.validator.js";

const router = express.Router();
router.use((req,res,next) => /^\/callback\/?$/i.test(req.path) ? oauthRateLimiter(req,res,next) : next());

// Callback endpoint (OAuth redirect in popup)
router.get("/callback", validate(oauthCallbackValidator), callbackHandler);

// Protected endpoints requiring MeghVault authentication
router.get("/auth-url", checkAuth, oauthRateLimiter, mutationProtection, requireImportsEnabled("google-photos"), getAuthUrlHandler);
router.get("/status", checkAuth, providerReadRateLimiter, mutationProtection, getStatusHandler);
router.get("/albums", checkAuth, providerReadRateLimiter, mutationProtection, requireImportsEnabled("google-photos"), validate(googlePhotosAlbumsValidator), listAlbumsHandler);
router.get("/media-items", checkAuth, providerReadRateLimiter, mutationProtection, requireImportsEnabled("google-photos"), validate(googlePhotosMediaValidator), listMediaItemsHandler);
router.post(
  "/import",
  checkAuth, mutationProtection,
  requireImportsEnabled("google-photos"),
  integrationRateLimiter,
  bulkImportThrottler,
  validate(googlePhotosImportValidator),
  trackThrottledWork(importItemsHandler)
);
router.post("/disconnect", checkAuth, mutationProtection, disconnectHandler);

// Google Photos Native Picker API (photospicker.googleapis.com)
router.post("/picker-session", checkAuth, oauthRateLimiter, mutationProtection, requireImportsEnabled("google-photos"), createPickerSessionHandler);
router.get(
  "/picker-session/:sessionId/status", checkAuth, providerReadRateLimiter,
  mutationProtection,
  requireImportsEnabled("google-photos"),
  validate(googlePhotosPickerSessionValidator),
  getPickerSessionStatusHandler
);
router.get(
  "/picker-session/:sessionId/items", checkAuth, providerReadRateLimiter,
  mutationProtection,
  requireImportsEnabled("google-photos"),
  validate(googlePhotosPickerSessionValidator),
  getPickerSessionItemsHandler
);

export default router;
