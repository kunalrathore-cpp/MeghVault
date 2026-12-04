import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";

const authUrlSchema = z.object({ url: z.string().url() });
const connectionSchema = z.object({
  connected: z.boolean(),
  email: z.string().email().nullable().optional(),
});
const pickerSessionSchema = z.object({
  sessionId: z.string().min(1).max(512),
  pickerUri: z.string().url(),
  mediaItemsSet: z.boolean().optional(),
  expireTime: z.string().optional(),
  pollingConfig: z.object({
    pollInterval: z.string().optional(),
    timeoutIn: z.string().optional(),
  }).optional(),
});
const pickerStatusSchema = z.object({
  sessionId: z.string().min(1),
  mediaItemsSet: z.boolean(),
});
const mediaItemSchema = z.object({
  id: z.string().min(1).max(512),
  name: z.string().min(1).max(1024).optional(),
  filename: z.string().min(1).max(1024).optional(),
  mimeType: z.string().max(256).optional(),
  baseUrl: z.string().url().optional(),
  type: z.string().max(32).optional(),
  isPickerApi: z.boolean().optional(),
  mediaFile: z.object({
    filename: z.string().max(1024).optional(),
    mimeType: z.string().max(256).optional(),
    baseUrl: z.string().url().optional(),
  }).passthrough().optional(),
}).passthrough();
const pickerItemsSchema = z.object({
  items: z.array(mediaItemSchema),
  nextPageToken: z.string().nullable().optional(),
});
const progressSchema = z.object({
  type: z.literal("progress"),
  rootFolder: z.string().optional(),
  currentFolder: z.string().optional(),
  folderPath: z.string().optional(),
  activeFile: z.object({ name: z.string().optional(), folderPath: z.string().optional() }).nullable().optional(),
  completed: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
  waiting: z.number().int().nonnegative().optional(),
  percent: z.number().min(0).max(100).optional(),
}).passthrough();
const completeSchema = z.object({
  type: z.literal("complete"),
  failedItems: z.array(z.object({ id: z.string().optional(), name: z.string().optional(), error: z.string().optional() }).passthrough()).optional(),
}).passthrough();

export type GooglePhotosConnection = z.infer<typeof connectionSchema>;
export type GooglePhotosPickerSession = z.infer<typeof pickerSessionSchema>;
export type GooglePhotosItem = z.infer<typeof mediaItemSchema>;
export type GooglePhotosProgress = z.infer<typeof progressSchema>;
export type GooglePhotosImportResult = z.infer<typeof completeSchema>;

function apiUrl(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The file service is not configured.");
  return base + path;
}

async function readResponseError(response: Response) {
  return readApiErrorMessage(response, "Google Photos could not complete the request. Please try again.");
}

async function requestJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(apiUrl(path), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(await readResponseError(response));
  return response.json() as Promise<unknown>;
}

export async function getGooglePhotosAuthUrl(signal?: AbortSignal) {
  const parsed = authUrlSchema.safeParse(await requestJson("/google-photos/auth-url", signal));
  if (!parsed.success) throw new Error("The Google Photos authorization response was invalid.");
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" || url.hostname !== "accounts.google.com") {
    throw new Error("Google returned an unexpected authorization address.");
  }
  return url.href;
}

/** Strip the legacy accessToken field returned by the server; credentials remain server-side. */
export async function getGooglePhotosStatus(signal?: AbortSignal): Promise<GooglePhotosConnection> {
  const parsed = connectionSchema.safeParse(await requestJson("/google-photos/status", signal));
  if (!parsed.success) throw new Error("The Google Photos connection status was invalid.");
  return parsed.data;
}

export async function createGooglePhotosPickerSession(signal?: AbortSignal): Promise<GooglePhotosPickerSession> {
  const response = await fetch(apiUrl("/google-photos/picker-session"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: "{}",
    signal,
  });
  if (!response.ok) throw new Error(await readResponseError(response));
  const parsed = pickerSessionSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error("Google Photos returned an invalid picker session.");
  const pickerUrl = new URL(parsed.data.pickerUri);
  if (pickerUrl.protocol !== "https:" || pickerUrl.hostname !== "photos.google.com") {
    throw new Error("Google Photos returned an unexpected picker address.");
  }
  return parsed.data;
}

export async function getGooglePhotosPickerStatus(sessionId: string, signal?: AbortSignal) {
  const response = await requestJson(`/google-photos/picker-session/${encodeURIComponent(sessionId)}/status`, signal);
  const parsed = pickerStatusSchema.safeParse(response);
  if (!parsed.success) throw new Error("Google Photos returned an invalid picker status.");
  return parsed.data;
}

const MAX_PICKER_ITEMS = 10_000;

export async function listGooglePhotosPickerItems(sessionId: string, signal?: AbortSignal): Promise<GooglePhotosItem[]> {
  const items: GooglePhotosItem[] = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    if (signal?.aborted) throw new DOMException("Google Photos import cancelled.", "AbortError");
    const params = new URLSearchParams();
    if (pageToken) params.set("pageToken", pageToken);
    const query = params.toString();
    const response = await requestJson(
      `/google-photos/picker-session/${encodeURIComponent(sessionId)}/items${query ? `?${query}` : ""}`,
      signal,
    );
    const parsed = pickerItemsSchema.safeParse(response);
    if (!parsed.success) throw new Error("Google Photos returned an invalid media list.");
    items.push(...parsed.data.items);
    pageToken = parsed.data.nextPageToken ?? undefined;
    pages += 1;
    if (items.length > MAX_PICKER_ITEMS || pages > MAX_PICKER_ITEMS / 100) {
      throw new Error("This selection is too large to import at once. Please select fewer items.");
    }
  } while (pageToken);
  return items;
}

export async function importGooglePhotosItems(
  items: readonly GooglePhotosItem[],
  targetDirId: string | null,
  options: { signal?: AbortSignal; onProgress?: (event: GooglePhotosProgress) => void } = {},
): Promise<GooglePhotosImportResult> {
  const response = await fetch(apiUrl("/google-photos/import"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/x-ndjson", "Content-Type": "application/json" },
    body: JSON.stringify({ items, targetDirId }),
    signal: options.signal,
  });
  if (!response.ok) {
    if (options.signal?.aborted || response.status === 499) throw new DOMException("Google Photos import cancelled.", "AbortError");
    throw new Error(await readResponseError(response));
  }
  if (!response.body) throw new Error("Google Photos did not provide an import progress stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: GooglePhotosImportResult | null = null;
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    let value: unknown;
    try { value = JSON.parse(line); }
    catch { throw new Error("Google Photos returned an invalid progress event."); }
    if (!value || typeof value !== "object" || !("type" in value) || typeof value.type !== "string") {
      throw new Error("Google Photos returned an invalid progress event.");
    }
    if (value.type === "progress") {
      const parsed = progressSchema.safeParse(value);
      if (!parsed.success) throw new Error("Google Photos returned invalid progress details.");
      options.onProgress?.(parsed.data);
    } else if (value.type === "complete") {
      const parsed = completeSchema.safeParse(value);
      if (!parsed.success) throw new Error("Google Photos returned an invalid completion response.");
      result = parsed.data;
    } else if (value.type === "cancelled") {
      throw new DOMException("Google Photos import cancelled.", "AbortError");
    } else if (value.type === "error") {
      throw new Error("error" in value && typeof value.error === "string" ? value.error : "Google Photos import failed.");
    } else {
      throw new Error("Google Photos returned an unknown progress event.");
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) handleLine(line);
    }
    buffer += decoder.decode();
    handleLine(buffer);
  } catch (error) {
    if (options.signal?.aborted) throw new DOMException("Google Photos import cancelled.", "AbortError");
    throw error;
  } finally {
    try { await reader.cancel(); } catch { /* Stream is already closed. */ }
    reader.releaseLock();
  }
  if (!result) throw new Error("Google Photos import ended before the server confirmed completion.");
  return result;
}
