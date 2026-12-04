import { mutationProtection, providerReadRateLimiter, searchRateLimiter, sharePasswordRateLimiter, shareTargetRateLimiter, zipExportRateLimiter } from "../middlewares/rateLimit.middleware.js";
import { cryptoPasswordThrottler, heavyMutationThrottler, trackThrottledWork, zipCompressionThrottler } from "../middlewares/throttler.middleware.js";

import express from "express";
import checkAuth from "../middlewares/auth.middleware.js";
import optionalAuth from "../middlewares/optionalAuth.middleware.js";
import {
  getShareSettings,
  inviteCollaborator,
  removeCollaborator,
  updateCollaboratorRole,
  updateLinkSettings,
  getPublicShareInfo,
  verifyPublicPassword,
  streamPublicFile,
  downloadPublicSharedFolder,
  getSharedWithMe,
  searchShareableUsers,
  importAssetToRoot,
  unlockSharedAsset,
} from "../controller/share.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { shareResourceParamValidator, shareCollaboratorParamValidator, publicShareTokenParamValidator, verifyPublicPasswordValidator, unlockSharedAssetValidator, inviteCollaboratorValidator, updateCollaboratorRoleValidator, updateLinkSettingsValidator, searchUsersValidator } from "../validators/share.validator.js";

const router = express.Router();
router.use("/public", providerReadRateLimiter);

// --- Public Endpoints (Accessible by Token) ---
router.get(
  "/public/:token",
  optionalAuth,
  validate(publicShareTokenParamValidator),
  getPublicShareInfo
);
router.post(
  "/public/:token/verify-password",
  sharePasswordRateLimiter,
  cryptoPasswordThrottler,
  validate(verifyPublicPasswordValidator),
  shareTargetRateLimiter,
  trackThrottledWork(verifyPublicPassword)
);
router.get(
  "/public/:token/download",
  zipExportRateLimiter,
  zipCompressionThrottler,
  optionalAuth,
  validate(publicShareTokenParamValidator),
  trackThrottledWork(downloadPublicSharedFolder)
);
router.get(
  "/public/:token/stream",
  optionalAuth,
  validate(publicShareTokenParamValidator),
  streamPublicFile
);
router.get(
  "/public/:token/stream/:fileId",
  optionalAuth,
  validate(publicShareTokenParamValidator),
  streamPublicFile
);

// --- Authenticated Collaboration Endpoints ---
router.get("/shared-with-me", checkAuth, mutationProtection, getSharedWithMe);
router.get(
  "/users/search",
  checkAuth, mutationProtection,
  validate(searchUsersValidator),
  searchRateLimiter,
  searchShareableUsers
);

// --- Authenticated Management Endpoints (Require User Session) ---
router.post(
  "/:resourceType/:resourceId/unlock",
  checkAuth, mutationProtection,
  sharePasswordRateLimiter,
  cryptoPasswordThrottler,
  validate(unlockSharedAssetValidator),
  shareTargetRateLimiter,
  trackThrottledWork(unlockSharedAsset)
);
router.get(
  "/:resourceType/:resourceId",
  checkAuth, mutationProtection,
  validate(shareResourceParamValidator),
  getShareSettings
);
router.post(
  "/:resourceType/:resourceId/import-to-root",
  checkAuth, mutationProtection,
  validate(shareResourceParamValidator),
  heavyMutationThrottler, trackThrottledWork(importAssetToRoot)
);
router.post(
  "/:resourceType/:resourceId/collaborators",
  checkAuth, mutationProtection,
  validate(inviteCollaboratorValidator),
  inviteCollaborator
);
router.delete(
  "/:resourceType/:resourceId/collaborators/:targetUserId",
  checkAuth, mutationProtection,
  validate(shareCollaboratorParamValidator),
  removeCollaborator
);
router.patch(
  "/:resourceType/:resourceId/collaborators/:targetUserId",
  checkAuth, mutationProtection,
  validate(updateCollaboratorRoleValidator),
  updateCollaboratorRole
);
router.patch(
  "/:resourceType/:resourceId/link",
  checkAuth, mutationProtection,
  validate(updateLinkSettingsValidator),
  updateLinkSettings
);

export default router;
