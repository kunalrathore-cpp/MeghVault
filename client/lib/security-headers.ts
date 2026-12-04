type SecurityOptions = { localPreview?: boolean };

export function getContentSecurityPolicy(production: boolean, { localPreview = false }: SecurityOptions = {}) {
  // Preview serves production assets over local HTTP; deployed CSP stays HTTPS-only.
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "form-action 'self'",
    // Explicit origins retain Google Picker and edge-injected analytics support.
    // Static production HTML only loads external scripts from these origins.
    `script-src 'self' ${production ? "" : " 'unsafe-eval' 'unsafe-inline'"} https://challenges.cloudflare.com https://static.cloudflareinsights.com https://apis.google.com https://*.gstatic.com`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://*.gstatic.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https://*.gstatic.com",
    // Signed R2 uploads and provider APIs use HTTPS origins outside this host.
    `connect-src 'self' https:${production ? "" : " http: ws: wss:"}`,
    "media-src 'self' blob: data: https:",
    "frame-src 'self' blob: https://api.meghvault.cloud https://challenges.cloudflare.com https://docs.google.com https://drive.google.com https://accounts.google.com",
    ...(production && !localPreview ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

/** Static SPA headers; local preview retains production script restrictions. */
export function getSecurityHeaders(production: boolean, options: SecurityOptions = {}) {
  return [
    {
      key: "Content-Security-Policy",
      value: getContentSecurityPolicy(production, options),
    },
    { key: "X-Frame-Options", value: "SAMEORIGIN" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value:
        "camera=(), microphone=(), geolocation=(), payment=(), usb=(), accelerometer=(), gyroscope=()",
    },
    // Preserve opener communication for Google/GitHub OAuth popup completion.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ...(production && !options.localPreview
      ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
      : []),
  ];
}
