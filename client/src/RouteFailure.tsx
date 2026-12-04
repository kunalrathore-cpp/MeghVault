import { useSyncExternalStore } from "react";
import { isRouteErrorResponse, Link, useRevalidator, useRouteError } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { SessionUnavailableError } from "@/lib/auth/session";
import { RouteStatus } from "./RouteStatus";

function subscribe(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function RouteFailure() {
  const error = useRouteError();
  const revalidator = useRevalidator();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const unavailable = error instanceof SessionUnavailableError;
  const forbidden = isRouteErrorResponse(error) && error.status === 403;
  const missing = isRouteErrorResponse(error) && error.status === 404;
  const busy = revalidator.state === "loading";
  const title = !online ? "You're offline" : missing ? "This page isn't here" : forbidden ? "This page needs permission" : unavailable ? "We can't connect right now" : "Something interrupted this page";
  const description = !online
    ? "Check your internet connection, then try again to return to your workspace."
    : missing
      ? "The link may have changed, or the address may be incorrect."
    : forbidden
      ? "Your account doesn't have access to this page. You can return to your workspace."
      : unavailable
        ? "MeghVault is temporarily unreachable. Please try again in a moment."
        : "We couldn't finish opening this page. Reload it to give it a fresh start.";

  return (
    <RouteStatus title={title} description={description} offline={!online} busy={busy}>
      {forbidden || missing ? <Link to="/directory">Return to workspace</Link> : (
        <button type="button" disabled={busy || !online} onClick={() => {
          if (unavailable) void revalidator.revalidate();
          else window.location.reload();
        }}>
          <RefreshCw size={18} aria-hidden="true" />
          {busy ? "Connecting…" : unavailable ? "Try again" : "Reload page"}
        </button>
      )}
    </RouteStatus>
  );
}
