import { safeLogError } from "../utils/safeLogError.util.js";
import { sendOTPService } from "../services/sendOTP.service.js";
import { OtpResendCooldownError } from "../services/otp.service.js";
import { EmailPolicyError } from "../services/emailPolicy.service.js";
import { TurnstileError, verifyTurnstile } from "../services/turnstile.service.js";

// Generate OTP for email authentication
export const generateOTP = async (req, res) => {
  try {
    const { email } = req.body;
    await verifyTurnstile(req.body.turnstileToken);
    const resData = await sendOTPService(email);
    return res.status(201).json(resData);
  } catch (error) {
    if (error instanceof EmailPolicyError || error instanceof TurnstileError) return res.status(error.status).json({ code: error.code, error: error.message });
    if (error instanceof OtpResendCooldownError) {
      return res
        .set("Retry-After", String(error.retryAfterSeconds))
        .status(429)
        .json({
          error: error.message,
          retryAfter: error.retryAfterSeconds,
        });
    }
    console.error("Error generating OTP:", safeLogError(error));
    return res.status(503).json({
      error: "Could not send a verification code. Please try again later.",
    });
  }
};

