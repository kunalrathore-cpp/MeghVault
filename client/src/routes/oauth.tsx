import { useSearchParams } from "react-router-dom";
import { OAuthCallback } from "@/components/auth/OAuthCallback";
import { isOAuthCallbackType } from "@/lib/auth/oauth-callback";
export default function OAuth() {
  const [params] = useSearchParams();
  const type = params.get("type") || "";
  return (
    <OAuthCallback
      type={isOAuthCallbackType(type) ? type : "OAUTH_INVALID"}
      error={params.get("error")?.slice(0, 300)}
    />
  );
}
