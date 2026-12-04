
import { useEffect } from "react";
import { Link } from "react-router-dom";
import {
  isOAuthCallbackError,
  isOAuthCallbackSuccess,
  isOAuthIntegrationCompletion,
  type OAuthCallbackType,
} from "@/lib/auth/oauth-callback";

type OAuthCallbackProps = {
  type: OAuthCallbackType | "OAUTH_INVALID";
  error?: string;
};

export function OAuthCallback({ type, error }: OAuthCallbackProps) {
  const succeeded = isOAuthCallbackSuccess(type);
  const failed = isOAuthCallbackError(type);
  const isIntegrationCompletion = isOAuthIntegrationCompletion(type);

  useEffect(() => {
    const result = { type, ...(error ? { error } : {}) };

    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(result, window.location.origin);
      window.close();
      return;
    }

    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("meghvault-oauth");
      channel.postMessage(result);
      channel.close();
    }

    if (succeeded) {
      if (isIntegrationCompletion) window.close();
      else window.location.replace("/");
    }
  }, [error, isIntegrationCompletion, succeeded, type]);

  if (succeeded) {
    return <main role="status">{isIntegrationCompletion ? "Connection complete. Closing this window…" : "Sign-in complete. Returning to MeghVault…"}</main>;
  }

  const message = failed ? error || "Sign-in could not be completed. Please try again." : "This sign-in link is not valid.";

  return (
    <main role="alert">
      <p>{message}</p>
      <Link to="/auth">Return to sign in</Link>
    </main>
  );
}
