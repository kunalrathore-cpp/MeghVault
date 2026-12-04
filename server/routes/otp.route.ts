import { otpRecipientRateLimiter, otpSendRateLimiter, otpTargetRateLimiter } from "../middlewares/rateLimit.middleware.js";

import express from "express";
import { generateOTP } from "../controller/otp.controller.js";
import { validate } from "../middlewares/validate.middleware.js";
import { generateOtpValidator } from "../validators/otp.validator.js";

const router = express.Router();

// Generate OTP (rate-limited to prevent email bombing and API quota abuse)
router.post(
  "/",
  otpSendRateLimiter,
  validate(generateOtpValidator),
  otpTargetRateLimiter,
  otpRecipientRateLimiter,
  generateOTP
);

export default router;