import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import type { RequestHandler } from "express";
import { MongoRateLimitStore, privateLimitKey } from "../services/rateLimitStore.service.js";
import { positiveIntegerSetting } from "../config/abuseProtection.js";

export function getIpIdentifier(req): string {
  return `ip_${ipKeyGenerator(req.ip || req.socket?.remoteAddress || "127.0.0.1")}`;
}

/** Only trust an account after authentication middleware verified its session. */
export function getClientIdentifier(req): string {
  return req.foundUser?._id ? `user_${req.foundUser._id}` : getIpIdentifier(req);
}

export function createRateLimiter({ name, windowMs, max, message, keyGenerator = getClientIdentifier, shared = true,
}: { name: string; windowMs: number; max: number; message: string; keyGenerator?: (req: any) => string; shared?: boolean }): RequestHandler {
  return rateLimit({
    windowMs, limit: max, standardHeaders: "draft-7", legacyHeaders: false,
    keyGenerator, ...(shared ? { store: new MongoRateLimitStore(name, windowMs) } : {}), passOnStoreError: false,
    skip: (req) => req.method === "OPTIONS", message,
    handler(req, res) {
      const retryAfter = Math.max(1, Math.ceil(((req.rateLimit?.resetTime?.getTime() ?? Date.now() + windowMs) - Date.now()) / 1000));
      res.set("Retry-After", String(retryAfter)).status(429).json({ code: "RATE_LIMITED", error: message, retryAfter });
    },
  });
}

const policy = (name: string, setting: string, max: number, message: string, windowMs = 15 * 60_000, keyGenerator = getClientIdentifier) =>
  createRateLimiter({ name, windowMs, max: positiveIntegerSetting(setting, max), message, keyGenerator });

// Cheap per-process IP guard precedes parsers and DB work. Business counters are shared.
export const globalRateLimiter = createRateLimiter({ name: "global", windowMs: 15 * 60_000,
  max: positiveIntegerSetting("RATE_LIMIT_GLOBAL_MAX", 1200), shared: false, keyGenerator: getIpIdentifier,
  message: "Too many requests. Please wait before trying again." });
export const otpSendRateLimiter = policy("otp-send", "RATE_LIMIT_OTP_SEND_MAX", 5, "Too many code requests. Please try again later.", 10 * 60_000, getIpIdentifier);
export const authVerifyRateLimiter = policy("auth-verify", "RATE_LIMIT_AUTH_VERIFY_MAX", 10, "Too many verification attempts. Please try again later.");
export const sharePasswordRateLimiter = policy("share-password", "RATE_LIMIT_SHARE_PASS_MAX", 10, "Too many security key attempts. Please try again later.");
export const fileUploadRateLimiter = policy("upload-start", "RATE_LIMIT_UPLOAD_MAX", 60, "Upload start limit reached. Please wait before starting more files.");
export const uploadControlRateLimiter = policy("upload-control", "RATE_LIMIT_UPLOAD_CONTROL_MAX", 600, "Too many upload control requests. Please retry shortly.");
export const uploadAbortRateLimiter = policy("upload-abort", "RATE_LIMIT_UPLOAD_ABORT_MAX", 120, "Too many cancellation requests. Please retry shortly.");
export const zipExportRateLimiter = policy("zip-export", "RATE_LIMIT_ZIP_MAX", 20, "Archive download limit reached. Please try again later.");
export const integrationRateLimiter = policy("import-start", "RATE_LIMIT_INTEGRATION_MAX", 30, "Import start limit reached. Please try again later.");
export const oauthRateLimiter = policy("oauth", "RATE_LIMIT_OAUTH_MAX", 60, "Too many authorization requests. Please try again later.");
export const logoutRateLimiter = policy("logout", "RATE_LIMIT_LOGOUT_MAX", 30, "Too many sign-out requests. Please retry shortly.", 60_000, getIpIdentifier);
export const searchRateLimiter = policy("user-search", "RATE_LIMIT_SEARCH_MAX", 30, "Too many user searches. Please retry shortly.", 60_000);
export const mutationRateLimiter = policy("mutation", "RATE_LIMIT_MUTATION_MAX", 120, "Too many changes. Please retry shortly.", 60_000);
export const providerReadRateLimiter = policy("provider-read", "RATE_LIMIT_PROVIDER_READ_MAX", 120, "Too many provider requests. Please retry shortly.", 60_000);

export const mutationProtection: RequestHandler = (req, res, next) =>
  ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) ? mutationRateLimiter(req, res, next) : next();

// Additional target budgets prevent IP rotation from bypassing credential limits.
const accountTarget = (req) => privateLimitKey(String(req.foundUser?._id || req.body?.email || "").trim().toLowerCase());
export const otpTargetRateLimiter = policy("otp-target", "RATE_LIMIT_OTP_TARGET_MAX", 5, "Too many code requests for this account. Please try again later.", 10 * 60_000, accountTarget);
export const otpRecipientRateLimiter = policy("otp-recipient", "RATE_LIMIT_OTP_TARGET_MAX", 5, "Too many code requests for this email. Please try again later.", 10 * 60_000,
  (req) => privateLimitKey(String(req.body?.newEmail || req.foundUser?.email || req.body?.email || "").trim().toLowerCase()));
export const authTargetRateLimiter = policy("auth-target", "RATE_LIMIT_AUTH_TARGET_MAX", 10, "Too many verification attempts for this account. Please try again later.", 15 * 60_000, accountTarget);
export const shareTargetRateLimiter = policy("share-target", "RATE_LIMIT_SHARE_TARGET_MAX", 50, "Too many security key attempts for this item. Please try again later.", 15 * 60_000,
  (req) => privateLimitKey(String(req.params.token || `${req.params.resourceType}:${req.params.resourceId}`)));
