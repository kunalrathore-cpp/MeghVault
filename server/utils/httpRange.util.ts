/** Single RFC byte range. Reject multipart/invalid ranges rather than buffering. */
export function parseByteRange(header: string | null | undefined, size: number): { offset: number; length: number } | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(size) || size <= 0) throw new RangeError("Unsatisfiable range");
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start || (!match[1] && Number(match[2]) <= 0)) throw new RangeError("Unsatisfiable range");
  return { offset: start, length: end - start + 1 };
}

export function permitsRange(ifRange: string | null | undefined, etag: string, modified: Date): boolean {
  if (!ifRange) return true;
  if (ifRange.startsWith('"') || ifRange.startsWith("W/")) return ifRange === etag && !ifRange.startsWith("W/");
  const date = Date.parse(ifRange);
  return Number.isFinite(date) && Math.floor(modified.getTime() / 1000) <= Math.floor(date / 1000);
}
