import { z } from "zod";
import { directUpload } from "@/lib/api/direct-upload";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";

type JsonRecord = Record<string, unknown>;

const profileUpdateResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().email(),
    profile: z.string().nullable().optional(),
    profileImageLastChangedAt: z.string().datetime().optional(),
    role: z.enum(["Admin", "User"]),
  }),
});

export type ProfileUpdateResponse = z.infer<typeof profileUpdateResponseSchema>;

async function request(path: string, method: string, payload?: JsonRecord): Promise<JsonRecord> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) throw new Error("The account service is not configured.");

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(apiErrorMessageFromPayload(response.status, body, "The request failed. Please try again."));
  }

  return typeof body === "object" && body !== null ? body as JsonRecord : {};
}

export async function updateAccountProfile(payload: {
  name?: string;
  profile?: Blob | null;
}): Promise<ProfileUpdateResponse> {
  let response: unknown;
  if (payload.profile instanceof Blob) {
    const image = payload.profile;
    if (!["image/jpeg", "image/png", "image/webp"].includes(image.type))
      throw new Error("Choose a PNG, JPEG, or WebP image.");
    if (!image.size) throw new Error("This image could not be processed.");
    if (image.size > 1024 * 1024) throw new Error("Profile images must be 1 MB or smaller.");
    response = await directUpload(image, "profile." + (image.type.split("/")[1] || "png"), null, "profile");
  } else response = await request("/user/profile", "PATCH", payload);
  const parsed = profileUpdateResponseSchema.safeParse(response);
  if (!parsed.success) {
    throw new Error("The account service returned an unexpected profile update.");
  }
  return parsed.data;
}

export function logoutCurrentSession() {
  return request("/user/logout", "POST");
}

export function requestEmailChangeOtp(newEmail: string) {
  return request("/user/change-email/request-old-otp", "POST", { newEmail });
}

export function verifyCurrentEmailOtp(newEmail: string, otp: string) {
  return request("/user/change-email/verify-old-otp", "POST", { newEmail, otp });
}

export function resendNewEmailOtp(newEmail: string, changeToken: string) {
  return request("/user/change-email/resend-new-otp", "POST", { newEmail, changeToken });
}

export function confirmNewEmailOtp(newEmail: string, otp: string, changeToken: string) {
  return request("/user/change-email/confirm-new-otp", "POST", { newEmail, otp, changeToken });
}

export function requestOwnershipTransferOtp(targetEmail: string) {
  return request("/user/transfer-ownership/request-otp", "POST", { targetEmail });
}

export function confirmOwnershipTransfer(targetEmail: string, otp: string) {
  return request("/user/transfer-ownership/confirm", "POST", { targetEmail, otp });
}

export function requestAccountDeletionOtp() {
  return request("/user/delete-account/request-otp", "POST", {});
}

export function confirmAccountDeletion(otp: string, confirmationText: string) {
  return request("/user/delete-account/confirm", "POST", { otp, confirmationText });
}
