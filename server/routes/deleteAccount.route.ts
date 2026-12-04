import { authTargetRateLimiter, authVerifyRateLimiter, mutationProtection, otpSendRateLimiter, otpTargetRateLimiter } from "../middlewares/rateLimit.middleware.js";
import { accountOperationThrottler, trackThrottledWork } from "../middlewares/throttler.middleware.js";
import express from "express";
import checkAuth from "../middlewares/auth.middleware.js";
import {
  requestDeleteAccountOtp,
  confirmDeleteAccount,
} from "../controller/user.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { requestDeleteAccountOtpValidator, confirmDeleteAccountValidator } from "../validators/user.validator.js";

const router = express.Router();

/**
 * Request OTP code for permanent account deletion
 * POST /api/delete-account/request-otp
 */
router.post(
  "/request-otp",
  checkAuth, mutationProtection,
  otpSendRateLimiter,
  validate(requestDeleteAccountOtpValidator),
  otpTargetRateLimiter,
  requestDeleteAccountOtp
);

/**
 * Confirm and permanently delete account with OTP verification
 * POST /api/delete-account/confirm
 */
router.post(
  "/confirm",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmDeleteAccountValidator),
  authTargetRateLimiter,
  trackThrottledWork(confirmDeleteAccount)
);

/**
 * Direct RESTful DELETE endpoint for account deletion
 * DELETE /api/delete-account
 */
router.delete(
  "/",
  checkAuth, mutationProtection,
  authVerifyRateLimiter,
  accountOperationThrottler,
  validate(confirmDeleteAccountValidator),
  authTargetRateLimiter,
  trackThrottledWork(confirmDeleteAccount)
);

export default router;
