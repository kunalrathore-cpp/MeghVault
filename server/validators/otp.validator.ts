import { z } from "zod";
import { emailSchema } from "./common.validator.js";

/**
 * Validates OTP generation payload
 * POST /api/otp
 */
export const generateOtpValidator = {
  body: z
    .object({
      email: emailSchema,
      turnstileToken: z.string().max(2048).optional(),
    })
    .strict(),
};
