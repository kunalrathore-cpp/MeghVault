export function normalizeOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value.trim()).origin;
  } catch {
    return null;
  }
}

export function getAllowedOrigins(): Set<string> {
  const configured = [
    process.env.CLIENT_URL || "http://localhost:3000",
    ...(process.env.CORS_ORIGINS || "").split(","),
    ...(process.env.NODE_ENV === "production"
      ? []
      : ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"]),
  ];
  return new Set(configured.map((value) => normalizeOrigin(value)).filter((origin): origin is string => Boolean(origin)));
}

