/** Convert BSON Long, bigint, or safe numeric byte counts without losing precision. */
export function toByteBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value >= 0n ? value : null;
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  if (value && typeof value === "object" && "toBigInt" in value && typeof value.toBigInt === "function") {
    try {
      return toByteBigInt(value.toBigInt());
    } catch {
      return null;
    }
  }
  return null;
}

/** JSON has no bigint type, so APIs expose exact byte counts as decimal strings. */
export function toApiByteSize(value: unknown): string | null {
  const bytes = toByteBigInt(value);
  return bytes === null ? null : bytes.toString();
}

/** Activity snapshots still use the legacy numeric event schema. */
export function toActivityByteSize(value: unknown): number {
  const bytes = toByteBigInt(value);
  return bytes !== null && bytes <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(bytes) : 0;
}
