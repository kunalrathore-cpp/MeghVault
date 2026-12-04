/** Reject invalid configuration at startup rather than silently disabling protection. */
export function positiveIntegerSetting(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > 1_000_000) {
    throw new Error(`${name} must be an integer between 1 and 1000000.`);
  }
  return value;
}
