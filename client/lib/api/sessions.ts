import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";

const userSessionSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  authMethod: z.enum(["email", "google", "github", "unknown"]),
  deviceType: z.enum(["desktop", "mobile", "tablet", "unknown"]),
  browserName: z.string().max(48),
  browserVersion: z.string().max(24),
  osName: z.string().max(48),
  maskedIpAddress: z.string().max(64),
  createdAt: z.string().datetime(),
  lastActiveAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  isCurrent: z.boolean(),
}).strict();

const sessionsResponseSchema = z.object({ sessions: z.array(userSessionSchema).max(20) }).strict();
const revokeResponseSchema = z.object({
  message: z.string(),
  revokedCount: z.number().int().nonnegative().optional(),
  revokedCurrent: z.boolean().optional(),
}).strict();

export type UserSession = z.infer<typeof userSessionSchema>;
export type UserSessionsResponse = z.infer<typeof sessionsResponseSchema>;
export type SessionRevokeResponse = z.infer<typeof revokeResponseSchema>;

async function sessionRequest(path: string, init: RequestInit = {}) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) throw new Error("The account service is not configured.");

  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", ...init.headers },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(apiErrorMessageFromPayload(response.status, body, "Could not update your sessions. Please try again."));
  }
  return body;
}

export async function getUserSessions(signal?: AbortSignal): Promise<UserSessionsResponse> {
  const body = await sessionRequest("/user/sessions", { signal });
  const parsed = sessionsResponseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The account service returned unexpected session details.");
  return parsed.data;
}

export async function revokeUserSession(sessionId: string): Promise<SessionRevokeResponse> {
  const body = await sessionRequest(`/user/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  const parsed = revokeResponseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The account service returned an unexpected session response.");
  return parsed.data;
}

export async function revokeOtherSessions(): Promise<SessionRevokeResponse> {
  const body = await sessionRequest("/user/sessions/revoke-others", { method: "POST" });
  const parsed = revokeResponseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The account service returned an unexpected session response.");
  return parsed.data;
}
