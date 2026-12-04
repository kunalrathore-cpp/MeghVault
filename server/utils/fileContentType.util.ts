import { lookup } from "mime-types";

/** Metadata is inferred by the server, never accepted as proof of the file's contents. */
export function fileContentType(filename: string): string {
  return lookup(filename) || "application/octet-stream";
}

/** Active documents must not run as trusted pages in a preview frame. */
export function requiresAttachment(type: string): boolean {
  return ["text/html", "application/xhtml+xml", "image/svg+xml", "text/xml", "application/xml"].includes(type);
}
