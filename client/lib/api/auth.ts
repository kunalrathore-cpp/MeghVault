import { getApiBaseUrl } from "@/lib/auth/config";
import type { EmailInput } from "@/lib/validation/auth";
import * as z from "zod/mini";
import { emailSchema, verificationCodeSchema } from "@/lib/validation/auth";

const errorSchema = z.object({
  error: z.optional(z.string().check(z.maxLength(500))), message: z.optional(z.string().check(z.maxLength(500))),
  retryAfter: z.optional(z.number().check(z.positive())), code: z.optional(z.string().check(z.maxLength(100))),
});

export class AuthApiError extends Error {
  readonly retryAfterSeconds: number | undefined;
  readonly code: string | undefined;

  constructor(message: string, retryAfterSeconds?: number, code?: string) {
    super(message);
    this.name = "AuthApiError";
    this.retryAfterSeconds = retryAfterSeconds;
    this.code = code;
  }
}

async function postAuthRequest(path: string, payload: Record<string, string>, fallback: string) {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) throw new Error("AUTH_API_NOT_CONFIGURED");

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "POST",
    headers: { "Accept": "application/json", "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const parsed = errorSchema.safeParse(await response.json().catch(() => null));
    const body = parsed.success ? parsed.data : null;
    const headerRetryAfter = Number.parseInt(response.headers.get("Retry-After") || "", 10);
    const retryAfterSeconds = Number.isFinite(headerRetryAfter) && headerRetryAfter > 0
      ? headerRetryAfter
      : typeof body?.retryAfter === "number" && body.retryAfter > 0
        ? Math.ceil(body.retryAfter)
        : undefined;
    throw new AuthApiError(
      body?.error || body?.message || fallback,
      retryAfterSeconds,
      body?.code,
    );
  }
}

export function sendEmailVerificationCode(payload: EmailInput & { turnstileToken?: string }) {
  return postAuthRequest(
    "/otp",
    z.extend(emailSchema, { turnstileToken: z.optional(z.string().check(z.maxLength(2048))) }).parse(payload),
    "We could not send a verification code. Please try again.",
  );
}

export function authenticateWithEmailCode(payload: EmailInput & { code: string }) {
  return postAuthRequest(
    "/auth",
    { email: emailSchema.parse(payload).email, otp: verificationCodeSchema.parse(payload.code) },
    "We could not verify the code. Please try again.",
  );
}
