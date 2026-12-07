export type ReaderView = "page" | "reading";
export type ReaderZoomMode = "auto" | "fit" | "manual";
export type DocxReaderState = { zoom: number; count: number; active: number; capped: boolean };
/** Frame messages contain only bounded UI state, never document HTML or executable commands. */
export function parseDocxReaderState(value: unknown): DocxReaderState | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const { zoom, count, active, capped } = data;
  if (data.type !== "reader-state" || typeof zoom !== "number" || !Number.isFinite(zoom) || zoom < .1 || zoom > 3 ||
      typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > 1000 ||
      typeof active !== "number" || !Number.isInteger(active) || active < -1 || active >= count ||
      (count === 0 ? active !== -1 : active < 0) || typeof capped !== "boolean") return null;
  return { zoom, count, active, capped };
}
