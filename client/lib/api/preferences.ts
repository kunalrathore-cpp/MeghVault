import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "./api-error";
import { preferencesSchema, type PreferencePatch } from "@/lib/preferences";

export class PreferenceRequestError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterMs = 0) { super(message); }
}
async function request(method: "GET" | "PATCH", signal?: AbortSignal, patch?: PreferencePatch) {
  const response = await fetch(`${getApiBaseUrl()}/user/preferences`, {
    method, credentials: "include", cache: "no-store", signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]),
    headers: { Accept: "application/json", ...(patch ? { "Content-Type": "application/json" } : {}) },
    ...(patch ? { body: JSON.stringify(patch) } : {}),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    // JSON fallback works when a cross-origin browser cannot read Retry-After.
    const seconds = Number(response.headers.get("Retry-After") ?? body?.retryAfter ?? 0);
    throw new PreferenceRequestError(apiErrorMessageFromPayload(response.status, body, "Could not save your preferences."), response.status,
      Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0);
  }
  return preferencesSchema.parse(body?.preferences);
}
export const getPreferences = (signal?: AbortSignal) => request("GET", signal);
export const savePreferences = (patch: PreferencePatch, signal?: AbortSignal) => request("PATCH", signal, patch);
