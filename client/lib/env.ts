type PublicEnvKey =
  | "API_BASE_URL"
  | "TURNSTILE_SITE_KEY"
  | "GOOGLE_OAUTH_URL"
  | "GITHUB_OAUTH_URL"
  | "GOOGLE_API_KEY"
  | "GOOGLE_APP_ID";

/** Only browser-safe variables are supported. NEXT_PUBLIC is a rollout fallback. */
export function getPublicEnv(key: PublicEnvKey): string {
  const env = import.meta.env;
  return (
    env?.[`VITE_${key}`] ??
    env?.[`NEXT_PUBLIC_${key}`] ??
    (typeof process !== "undefined"
      ? (process.env[`VITE_${key}`] ?? process.env[`NEXT_PUBLIC_${key}`])
      : undefined) ??
    ""
  );
}
