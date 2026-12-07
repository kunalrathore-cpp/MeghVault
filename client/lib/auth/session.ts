import { redirect } from "react-router-dom";
import { getApiBaseUrl } from "./config";
export type Session = { role: "Admin" | "User" };
export class SessionUnavailableError extends Error {
  constructor() {
    super("Authentication service unavailable. Please try again.");
    this.name = "SessionUnavailableError";
  }
}
export async function getSession(
  signal?: AbortSignal,
): Promise<Session | null> {
  const timeout = AbortSignal.timeout(12_000);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    // This probe represents guests explicitly; protected APIs still require authentication.
    response = await fetch(`${getApiBaseUrl()}/user/session-status`, {
      credentials: "include",
      cache: "no-store",
      signal: requestSignal,
      headers: { Accept: "application/json" },
    });
  } catch (error) {
    // Navigation cancellation is not an outage. A timeout or network failure is.
    if (signal?.aborted) throw error;
    throw new SessionUnavailableError();
  }
  if (response.status === 401) return null;
  if (!response.ok)
    throw new SessionUnavailableError();
  const value: unknown = await response.json();
  if (
    !value ||
    typeof value !== "object" ||
    !("role" in value) ||
    (value.role !== null && value.role !== "Admin" && value.role !== "User")
  )
    throw new Error("Unexpected session response.");
  return value.role === null ? null : { role: value.role };
}
export function safeReturnTo(value: string | null) {
  return value && /^\/share\/[A-Za-z0-9]{1,12}$/.test(value) ? value : "/";
}

export async function requireSession({ request }: { request: Request }) {
  const session = await getSession(request.signal);
  if (!session) throw redirect("/auth");
  const p = new URL(request.url).pathname;
  if ((p === "/admin" || p.startsWith("/admin/")) && session.role !== "Admin")
    throw new Response("Administrator access required", { status: 403 });
  return session;
}
