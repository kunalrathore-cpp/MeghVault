const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
});
const integerFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function formatModifiedAt(value: string) { const date = new Date(value); return value && Number.isFinite(date.getTime()) ? dateFormatter.format(date) : "—"; }
export function formatByteCount(bytes: number | string) {
  const value = typeof bytes === "string" && /^\d+$/.test(bytes)
    ? BigInt(bytes)
    : typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0
      ? BigInt(Math.floor(bytes))
      : BigInt(0);
  return integerFormatter.format(value);
}

export function formatFileSize(bytes: number | string) {
  const units = ["B", "KB", "MB", "GB", "TB", "PB", "EB"];
  const value = typeof bytes === "string" && /^\d+$/.test(bytes)
    ? BigInt(bytes)
    : typeof bytes === "number" && Number.isFinite(bytes) && bytes >= 0
      ? BigInt(Math.floor(bytes))
      : BigInt(0);
  let unitIndex = 0;
  while (unitIndex < units.length - 1 && value >= BigInt(1024) ** BigInt(unitIndex + 1)) unitIndex++;
  const divisor = BigInt(1024) ** BigInt(unitIndex);
  const roundedTenths = (value * BigInt(10) + divisor / BigInt(2)) / divisor;
  const whole = roundedTenths / BigInt(10);
  const fraction = roundedTenths % BigInt(10);
  const formatted = fraction === BigInt(0) ? integerFormatter.format(whole) : `${integerFormatter.format(whole)}.${fraction}`;
  return `${formatted} ${units[unitIndex]}`;
}
