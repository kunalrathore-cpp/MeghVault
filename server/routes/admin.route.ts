import { accountOperationThrottler, adminStorageThrottler, fileUploadThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";
import { fileUploadRateLimiter } from "../middlewares/rateLimit.middleware.js";

import { validateUploadHeaders } from "../utils/uploadLimit.util.js";
import express from "express";
import { getAdminR2Storage } from "../controller/cloudflareAnalytics.controller.js";
import { getAdminImportSettings, patchAdminImportSettings } from "../controller/importSettings.controller.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.middleware.js";
import { importSettingsWriteLimiter } from "../middlewares/importSettingsRateLimit.middleware.js";
import { importSettingsPatchSchema } from "../validators/importSettings.validator.js";
import {
  verifyAdminAccess,
  getAdminStats,
  getAllUsers,
  getAdminUsersPage,
  getUserById,
  getUserStorage,
  adminCreateFolder,
  adminUploadFile,
  updateUserRole,
  forceLogoutUser,
  deleteUserAccount,
} from "../controller/admin.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { adminUserIdParamValidator, adminUserListQueryValidator, adminUserPageQueryValidator, adminUserStorageValidator, adminCreateFolderValidator, adminUpdateUserRoleValidator } from "../validators/admin.validator.js";

const router = express.Router();
router.get("/import-settings", getAdminImportSettings);
router.patch("/import-settings", requireTrustedOrigin, importSettingsWriteLimiter, validate({ body: importSettingsPatchSchema }), patchAdminImportSettings);

// Admin Verification Endpoint
router.get("/verify", verifyAdminAccess);

// Telemetry & Users
router.get("/stats", getAdminStats);
router.get("/storage-usage", getAdminR2Storage);
router.get("/users", validate(adminUserListQueryValidator), getAllUsers);
router.get("/users/page", validate(adminUserPageQueryValidator), getAdminUsersPage);

// Inspect user profile and bounded, read-only storage metadata.
router.get("/users/:userId", validate(adminUserIdParamValidator), getUserById);
router.get(
  "/users/:userId/storage",
  validate(adminUserStorageValidator),
  adminStorageThrottler,
  trackThrottledWork(getUserStorage)
);
router.post("/users/:userId/storage/folder", validate(adminCreateFolderValidator), adminCreateFolder);
router.post("/users/:userId/storage/file", validate(adminUserStorageValidator), validateUploadHeaders, fileUploadRateLimiter, fileUploadThrottler, trackThrottledWork(adminUploadFile));

// User Management Actions
router.patch(
  "/users/:userId/role",
  validate(adminUpdateUserRoleValidator),
  updateUserRole
);
router.post(
  "/users/:userId/logout",
  validate(adminUserIdParamValidator),
  forceLogoutUser
);
router.delete(
  "/users/:userId",
  validate(adminUserIdParamValidator),
  accountOperationThrottler, trackThrottledWork(deleteUserAccount)
);

export default router;
