export type DocumentPreviewKind = "text" | "docx" | "pdf";
export const TEXT_PREVIEW_LIMIT = 1024 * 1024;
export const DOCX_PREVIEW_LIMIT = 8 * 1024 * 1024;
export const PDF_PREVIEW_LIMIT = 25 * 1024 * 1024;
const textExtensions = new Set("txt text md markdown log csv tsv json jsonc xml yaml yml toml ini cfg conf env properties sql graphql gql ts tsx js jsx mjs cjs mts cts css scss sass less html htm vue svelte py rb php java kt kts c h cpp hpp cs go rs swift sh bash zsh ps1 bat cmd dockerfile gitignore gitattributes".split(" "));
export function documentPreviewKind(name: string): DocumentPreviewKind | null {
  const extension = name.toLowerCase().split(".").pop()!;
  if (extension === "pdf" || extension === "docx") return extension;
  if (textExtensions.has(extension) || /^(readme|license|licence|dockerfile|makefile|procfile)(\..*)?$/i.test(name)) return "text";
  return null;
}
export function decodePreviewText(bytes: Uint8Array) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  let text: string;
  try { text = new TextDecoder(encoding, { fatal: true }).decode(bytes); }
  catch { throw new Error("This file uses an unsupported text encoding. Download it to read it."); }
  if (text.includes("\0")) throw new Error("This appears to be a binary file. Download it to open it.");
  return text;
}

/** Streams are bounded even when the server ignores Range or omits Content-Length. */
export async function fetchPreviewBytes(url: string, limit: number, signal: AbortSignal, truncate = false) {
  let response = await fetch(url, {
    credentials: "include", cache: "no-store", signal,
    headers: truncate ? { Range: `bytes=0-${limit}` } : undefined,
  });
  // Some authenticated media endpoints return 416 for a Range request on an empty file.
  if (truncate && response.status === 416) {
    await response.body?.cancel();
    response = await fetch(url, { credentials: "include", cache: "no-store", signal });
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(response.status === 401 ? "Your session expired. Sign in again to preview this file." : "Unable to load this preview. Try again or download the file.");
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Preview streaming is unavailable. Download the file instead.");
  const chunks: Uint8Array[] = [];
  let length = 0, truncated = false;
  try {
    if (!truncate && Number(response.headers.get("Content-Length")) > limit) throw new Error("This file is too large to preview safely. Download it instead.");
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > limit) {
        if (!truncate) throw new Error("This file is too large to preview safely. Download it instead.");
        chunks.push(value.slice(0, limit - length)); length = limit; truncated = true; break;
      }
      chunks.push(value); length += value.length;
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  // A server may cap its returned range before the byte beyond our limit.
  const range = response.headers.get("Content-Range")?.match(/\/(\d+)$/);
  truncated ||= Boolean(range && Number(range[1]) > length);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return { bytes, truncated };
}
