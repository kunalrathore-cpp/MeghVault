import { getPublicEnv } from "@/lib/env";
export type OAuthProvider = "google" | "github";

const providerUrls: Record<OAuthProvider, string | undefined> = {
  google: getPublicEnv("GOOGLE_OAUTH_URL"),
  github: getPublicEnv("GITHUB_OAUTH_URL"),
};

export function getOAuthStartUrl(provider: OAuthProvider) {
  return providerUrls[provider] || (getApiBaseUrl() ? `${getApiBaseUrl()}/auth/${provider}` : "");
}

export function getApiBaseUrl() {
  const base = getPublicEnv("API_BASE_URL").trim();
  if (typeof window !== "undefined") return new URL(base || "/api", window.location.origin).href.replace(/\/$/, "");
  return base.replace(/\/$/, "");
}
