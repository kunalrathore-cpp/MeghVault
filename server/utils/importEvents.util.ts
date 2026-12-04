import type { Response } from "express";

/** Preserve exact MongoDB byte counts without modifying BigInt.prototype globally. */
export function encodeImportEvent(event: unknown): string {
  return JSON.stringify(event, (_key, value: unknown) => typeof value === "bigint" ? value.toString() : value) + "\n";
}

export function writeImportEvent(response: Pick<Response, "writableEnded" | "destroyed" | "write">, event: unknown): void {
  if (response.writableEnded || response.destroyed) return;
  // Serialization errors must reach the controller's error handler. Silently
  // dropping a completion event reports a successful import as a failure.
  const line = encodeImportEvent(event);
  response.write(line);
}
