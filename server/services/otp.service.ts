import { createHmac, randomInt } from "node:crypto";
import OTP from "../models/otp.model.js";

export const OTP_LIFETIME_MS = 3 * 60 * 1000;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;

export class OtpResendCooldownError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds = Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000)) {
    super("Please wait before requesting another verification code.");
    this.name = "OtpResendCooldownError";
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterSeconds));
  }
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function createOtpDigest(email: string, code: string): string {
  const secret = process.env.OTP_HASH_SECRET || process.env.MY_SECERT_KEY;
  if (!secret || secret.length < 32) {
    throw new Error("OTP hashing requires a secret of at least 32 characters.");
  }

  return createHmac("sha256", secret)
    .update(`${email.trim().toLowerCase()}\0${code.trim()}`)
    .digest("hex");
}

/** Atomically verifies and consumes a current OTP so it cannot be replayed. */
export async function verifyAndConsumeOtpCode(email: string, code: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const expiresAfter = new Date(Date.now() - OTP_LIFETIME_MS);
  const digest = createOtpDigest(normalizedEmail, code);
  const currentCodeFilter = {
    email: normalizedEmail,
    createdAt: { $gt: expiresAfter },
    attempts: { $lt: OTP_MAX_ATTEMPTS },
  };

  const consumed = await OTP.findOneAndDelete({
    ...currentCodeFilter,
    otp: digest,
  });
  if (consumed) return { status: "consumed" as const, record: consumed };

  // Count failed guesses atomically across app instances. A code is invalidated
  // after five guesses, even when requests come from different IP addresses.
  const updated = await OTP.findOneAndUpdate(
    currentCodeFilter,
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (updated && updated.attempts >= OTP_MAX_ATTEMPTS) {
    await OTP.deleteOne({
      email: normalizedEmail,
      createdAt: updated.createdAt,
      attempts: { $gte: OTP_MAX_ATTEMPTS },
    });
    return { status: "expired" as const };
  }

  if (updated) return { status: "invalid" as const };

  const activeCode = await OTP.findOne({ email: normalizedEmail })
    .select("createdAt attempts")
    .lean();
  if (
    activeCode &&
    activeCode.createdAt > expiresAfter &&
    (activeCode.attempts ?? 0) < OTP_MAX_ATTEMPTS
  ) {
    return { status: "invalid" as const };
  }

  return { status: "expired" as const };
}

export async function consumeOtpCode(email: string, code: string) {
  const result = await verifyAndConsumeOtpCode(email, code);
  return result.status === "consumed" ? result.record : null;
}
