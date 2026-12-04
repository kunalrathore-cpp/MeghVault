import { redirect } from "react-router-dom";
import { getApiBaseUrl } from "./config";
export type Session = { role: "Admin" | "User" };
export async function getSession(
  signal?: AbortSignal,
): Promise<Session | null> {
  const response = await fetch(`${getApiBaseUrl()}/user/session`, {
    credentials: "include",
    cache: "no-store",
    signal,
    headers: { Accept: "application/json" },
  });
  if (response.status === 401) return null;
  if (!response.ok)
    throw new Error("Authentication service unavailable. Please try again.");
  const value: unknown = await response.json();
  if (
    !value ||
    typeof value !== "object" ||
    !("role" in value) ||
    (value.role !== "Admin" && value.role !== "User")
  )
    throw new Error("Unexpected session response.");
  return { role: value.role };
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
