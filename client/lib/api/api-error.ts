const DEFAULT_SESSION_MESSAGE = "Your session has expired. Sign in again.";
type ApiErrorPayload = {
  code?: unknown;
  error?: unknown;
  message?: unknown;
};
/** A 401 can be an invalid OTP/token, so preserve endpoint-specific errors. */
export function apiErrorMessageFromPayload(
  status: number,
  payload: unknown,
  fallback: string,
  sessionMessage = DEFAULT_SESSION_MESSAGE,
): string {
  const record = payload && typeof payload === "object" ? payload as ApiErrorPayload : null;
  const code = typeof record?.code === "string" ? record.code : "";
  const serverMessage = [record?.error, record?.message].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  )?.trim();
  if (
    code === "AUTHENTICATION_REQUIRED" ||
    code === "SESSION_EXPIRED" ||
    serverMessage === "Not LoggedIn!"
  ) return sessionMessage;
  if (serverMessage) return serverMessage.slice(0, 500);
  if (status === 401) return sessionMessage;
  return fallback;
}
export async function readApiErrorMessage(
  response: Response,
  fallback: string,
  sessionMessage = DEFAULT_SESSION_MESSAGE,
): Promise<string> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Empty or non-JSON error responses use the caller's safe fallback.
  }
  return apiErrorMessageFromPayload(response.status, payload, fallback, sessionMessage);
}