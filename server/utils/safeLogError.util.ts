/** Provider errors can contain Authorization headers, URLs and OTP/OAuth codes. */
export function safeLogError(error: unknown): { name: string; code?: string | number } {
  const record = error as { name?: unknown; code?: unknown } | null;
  const name = typeof record?.name === "string" && /^[A-Za-z0-9_]{1,64}$/.test(record.name) ? record.name : "Error";
  const code = record?.code;
  return { name, ...(typeof code === "number" || (typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code)) ? { code } : {}) };
}
