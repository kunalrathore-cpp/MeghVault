import { logoutRateLimiter } from "../middlewares/rateLimit.middleware.js";
import { authTargetRateLimiter, authVerifyRateLimiter, mutationProtection, otpRecipientRateLimiter, otpSendRateLimiter, otpTargetRateLimiter } from "../middlewares/rateLimit.middleware.js";

import { accountOperationThrottler, fileUploadThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";

import { parseStoredProfile } from "../services/storageProvider.service.js";
import { getPreferences, updatePreferences } from "../controller/preferences.controller.js";
import { preferencesPatchSchema } from "../validators/preferences.validator.js";
import { preferencesWriteLimiter } from "../middlewares/preferencesRateLimit.middleware.js";
import { listUserSessions, revokeOtherUserSessions, revokeUserSession } from "../controller/session.controller.js";
import { sessionIdValidator } from "../validators/session.validator.js";
import { sessionManagementRateLimiter } from "../middlewares/sessionManagementRateLimit.middleware.js";
import { requireTrustedOrigin } from "../middlewares/requireTrustedOrigin.middleware.js";
import express from "express";
import { getSubscription } from "../controller/subscription.controller.js";
import { requireAllowedNewEmail } from "../middlewares/emailPolicy.middleware.js";
import User from "../models/user.model.js";
import { deliverMedia } from "../services/mediaDelivery.service.js";
import checkAuth, { checkOptionalAuth } from "../middlewares/auth.middleware.js";
import {
  getSessionStatus,
  getUserProfile,
  updateUserProfile,
  userLogout,
  allUserSessionsLogout,
  requestOwnershipTransferOtp,
  confirmOwnershipTransfer,
  requestDeleteAccountOtp,
  confirmDeleteAccount,
  requestChangeEmailOldOtp,
  verifyChangeEmailOldOtp,
  resendChangeEmailNewOtp,
  confirmChangeEmailNewOtp,
} from "../controller/user.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updateProfileValidator, requestOwnershipTransferValidator, confirmOwnershipTransferValidator, requestDeleteAccountOtpValidator, confirmDeleteAccountValidator, requestChangeEmailOldOtpValidator, verifyChangeEmailOldOtpValidator, resendChangeEmailNewOtpValidator, confirmChangeEmailNewOtpValidator } from "../validators/user.validator.js";

const router = express.Router();
router.get("/session-status", checkOptionalAuth, mutationProtection, getSessionStatus);
router.get("/session", checkAuth, mutationProtection, getSessionStatus);
router.get("/subscription", checkAuth, mutationProtection, getSubscription);
router.get("/sessions", checkAuth, mutationProtection, listUserSessions);
router.delete("/sessions/:sessionId", checkAuth, mutationProtection, requireTrustedOrigin, validate(sessionIdValidator), sessionManagementRateLimiter, revokeUserSession);
router.post("/sessions/revoke-others", checkAuth, mutationProtection, requireTrustedOrigin, sessionManagementRateLimiter, revokeOtherUserSessions);
router.get("/preferences", checkAuth, mutationProtection, getPreferences);
router.patch("/preferences", checkAuth, mutationProtection, preferencesWriteLimiter, validate({ body: preferencesPatchSchema }), updatePreferences);
router.get("/profile-image/:imageId", checkAuth, mutationProtection, async (req, res, next) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(String(req.params.imageId))) return res.sendStatus(400);
    const key = `profile/${req.params.imageId}.webp`;
    const owner = await User.findOne({ profile: `r2:${key}` }).select("profile").lean();
    if (!owner) return res.sendStatus(404);
    return deliverMedia(req, res, { storageKey: key, storageProvider: parseStoredProfile(owner.profile)!.provider, name: "profile.webp" });
  } catch (error) { next(error); }
});

// User Profile
router.get("/", checkAuth, mutationProtection, getUserProfile);
router.patch(
  "/profile",
  checkAuth, mutationProtection,
  validate(updateProfileValidator),
  fileUploadThrottler,
  trackThrottledWork(updateUserProfile)
);

// User Logout
router.post("/logout", requireTrustedOrigin, logoutRateLimiter, userLogout);

// Logout All User Sessions
router.post("/logout-all", checkAuth, requireTrustedOrigin, logoutRateLimiter, allUserSessionsLogout);

// Account Ownership Transfer (Strictly Protected by checkAuth, mutationProtection, Rate Limiting & Validation)
router.post(
  "/transfer-ownership/request-otp",
  checkAuth, mutationProtection,
  otpSendRateLimiter,
  validate(requestOwnershipTransferValidator),
  otpTargetRateLimiter,
  requestOwnershipTransferOtp
);

router.post(
  "/transfer-ownership/confirm",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmOwnershipTransferValidator),
  authTargetRateLimiter,
  trackThrottledWork(confirmOwnershipTransfer)
);

// Dedicated Delete My Account Routes (Canonical kebab-case)
router.post(
  "/delete-account/request-otp",
  checkAuth, mutationProtection,
  otpSendRateLimiter,
  validate(requestDeleteAccountOtpValidator),
  otpTargetRateLimiter,
  requestDeleteAccountOtp
);

router.post(
  "/delete-account/confirm",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmDeleteAccountValidator),
  authTargetRateLimiter,
  trackThrottledWork(confirmDeleteAccount)
);

router.delete(
  "/delete-account",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmDeleteAccountValidator),
  authTargetRateLimiter,
  trackThrottledWork(confirmDeleteAccount)
);

// Account Email Change Routes (Dual-OTP Protected: Old Email Authorization -> New Email Verification)
router.post(
  "/change-email/request-old-otp",
  checkAuth, mutationProtection,
  otpSendRateLimiter,
  validate(requestChangeEmailOldOtpValidator),
  otpTargetRateLimiter,
  requireAllowedNewEmail,
  requestChangeEmailOldOtp
);

router.post(
  "/change-email/verify-old-otp",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  validate(verifyChangeEmailOldOtpValidator),
  otpRecipientRateLimiter,
  authTargetRateLimiter,
  requireAllowedNewEmail,
  verifyChangeEmailOldOtp
);

router.post(
  "/change-email/resend-new-otp",
  checkAuth, mutationProtection,
  otpSendRateLimiter,
  validate(resendChangeEmailNewOtpValidator),
  otpRecipientRateLimiter,
  otpTargetRateLimiter,
  requireAllowedNewEmail,
  resendChangeEmailNewOtp
);

router.post(
  "/change-email/confirm-new-otp",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmChangeEmailNewOtpValidator),
  authTargetRateLimiter,
  requireAllowedNewEmail,
  trackThrottledWork(confirmChangeEmailNewOtp)
);

export default router;
