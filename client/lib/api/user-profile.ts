import { storageSummarySchema } from "@/lib/storage";
import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";

const userProfileSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  email: z.string().email().optional(),
  profile: z.string().nullable().optional(),
  profileImageLastChangedAt: z.string().datetime().optional(),
  role: z.enum(["Admin", "User"]),
  plan: z.literal("free").default("free"),
  maxUploadSize: z.string().regex(/^\d+$/),
  maxStorageInBytes: z.string().regex(/^\d+$/),
  storage: storageSummarySchema,
  createdAt: z.string().optional(),
  authProvider: z.object({
    emailAuth: z.boolean().optional(),
    googleAuth: z.union([z.string(), z.null()]).optional(),
    githubAuth: z.union([z.string(), z.null()]).optional(),
  }).optional(),
  integrations: z.object({
    googleDrive: z.boolean().optional(),
    googlePhotos: z.boolean().optional(),
    github: z.boolean().optional(),
  }).optional(),
});

export type CurrentUserProfile = z.infer<typeof userProfileSchema>;

/** Resolve persisted profile images safely. Relative image paths live on the API origin. */
export function resolveProfileImageSrc(profile: string | null | undefined): string | null {
  const source = profile?.trim();
  if (!source) return null;
  if (/^r2:profile\/[a-f\d]{24}\.webp$/i.test(source)) {
    return `${getApiBaseUrl()}/user/profile-image/${source.slice(11, -5)}`;
  }

  if (/^data:image\/(?:svg\+xml|png|jpe?g|gif|webp);/i.test(source)) {
    return source.replace(/^data:image\/svg\+xml;utf8,/i, "data:image/svg+xml;charset=utf-8,");
  }

  try {
    const apiBaseUrl = getApiBaseUrl();
    if (!apiBaseUrl) return null;
    const apiOrigin = new URL(apiBaseUrl).origin;
    const imageUrl = new URL(source, `${apiOrigin}/`);
    if (imageUrl.protocol !== "http:" && imageUrl.protocol !== "https:") return null;
    return imageUrl.href;
  } catch {
    return null;
  }
}

export async function getCurrentUserProfile(signal?: AbortSignal): Promise<CurrentUserProfile> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) throw new Error("The account service is not configured.");

  const response = await fetch(`${apiBaseUrl}/user/`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(apiErrorMessageFromPayload(response.status, body, "Could not load your account."));
  }

  const parsed = userProfileSchema.safeParse(body);
  if (!parsed.success) throw new Error("The account service returned an unexpected profile.");
  return parsed.data;
}
