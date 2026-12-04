import { z } from "zod";
import { emailSchema, otpSchema } from "./common.validator.js";

/**
 * Validates unified passwordless authentication (Email + OTP)
 * POST /api/auth
 */
export const userAuthValidator = {
  body: z
    .object({
      email: emailSchema,
      otp: otpSchema,
    })
    .strict(),
};

/**
 * Validates OAuth callback query parameters (Google and GitHub)
 */
export const oauthCallbackValidator = {
  query: z
    .object({
      code: z.string().min(1).max(8192).optional(),
      state: z.string().min(1).max(8192).optional(),
      error: z.string().max(256).optional(),
      error_description: z.string().max(2048).optional(),
    })
    .passthrough(),
};
