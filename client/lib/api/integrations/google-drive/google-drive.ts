import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";

const authUrlSchema = z.object({ url: z.string().url() });
const connectionSchema = z.object({
  connected: z.boolean(),
  email: z.string().email().nullable().optional(),
  message: z.string().optional(),
});
const pickerTokenSchema = z.object({
  connected: z.literal(true),
  accessToken: z.string().min(1),
});
const driveFileSchema = z.object({
  id: z.string().min(1).max(512),
  name: z.string().min(1).max(1024),
  mimeType: z.string().max(256).nullable().optional(),
  iconLink: z.string().url().nullable().optional(),
  thumbnailLink: z.string().url().nullable().optional(),
  size: z.string().regex(/^\d+$/).nullable().optional(),
  modifiedTime: z.string().nullable().optional(),
});
const driveListSchema = z.object({
  files: z.array(driveFileSchema),
  nextPageToken: z.string().nullable().optional(),
  folderId: z.string().optional(),
});
const progressFileSchema = z.object({
  name: z.string().optional(),
  folderPath: z.string().optional(),
  size: z.number().nullable().optional(),
  time: z.number().optional(),
});
const progressSchema = z.object({
  type: z.literal("progress"),
  rootFolder: z.string().optional(),
  currentFolder: z.string().optional(),
  folderPath: z.string().optional(),
  activeFile: progressFileSchema.nullable().optional(),
  activeFiles: z.array(progressFileSchema).optional(),
  completed: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
  waiting: z.number().int().nonnegative().optional(),
  percent: z.number().min(0).max(100).optional(),
  recentCompleted: z.array(progressFileSchema).optional(),
}).passthrough();
const completeSchema = z.object({
  type: z.literal("complete"),
  message: z.string().optional(),
  importedFiles: z.array(z.unknown()).optional(),
  importedFolders: z.array(z.unknown()).optional(),
  failedItems: z.array(z.object({
    id: z.string().optional(),
    name: z.string().optional(),
    error: z.string().optional(),
  }).passthrough()).optional(),
}).passthrough();

export type GoogleDriveFile = z.infer<typeof driveFileSchema>;
export type GoogleDriveConnection = z.infer<typeof connectionSchema>;
export type GoogleDriveProgress = z.infer<typeof progressSchema>;
export type GoogleDriveImportResult = z.infer<typeof completeSchema>;

function apiUrl(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The file service is not configured.");
  return base + path;
}

async function readResponseError(response: Response) {
  return readApiErrorMessage(response, "Google Drive could not complete the request. Please try again.");
}

async function requestJson(path: string, signal?: AbortSignal) {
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

export async function disconnectGoogleDrive(signal?: AbortSignal) {
  const response = await fetch(apiUrl("/google-drive/disconnect"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(await readResponseError(response));
}

export async function getGoogleDriveAuthUrl(signal?: AbortSignal) {
  const parsed = authUrlSchema.safeParse(await requestJson("/google-drive/auth-url", signal));
  if (!parsed.success) throw new Error("The Google Drive authorization response was invalid.");
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" || url.hostname !== "accounts.google.com") {
    throw new Error("Google returned an unexpected authorization address.");
  }
  return url.href;
}

/** The response includes an access token for legacy picker clients; this schema intentionally strips it. */
export async function getGoogleDriveStatus(signal?: AbortSignal): Promise<GoogleDriveConnection> {
  const parsed = connectionSchema.safeParse(await requestJson("/google-drive/status", signal));
  if (!parsed.success) throw new Error("The Google Drive connection status was invalid.");
  return parsed.data;
}

/** Fetch the short-lived token only when the official Google Picker is opened. */
export async function getGoogleDrivePickerAccessToken(signal?: AbortSignal): Promise<string> {
  const parsed = pickerTokenSchema.safeParse(await requestJson("/google-drive/status", signal));
  if (!parsed.success) throw new Error("Google Drive is no longer connected. Reconnect and try again.");
  return parsed.data.accessToken;
}

export async function listGoogleDriveFiles({
  folderId = "root",
  search = "",
  pageToken,
}: { folderId?: string; search?: string; pageToken?: string }, signal?: AbortSignal) {
  const params = new URLSearchParams({ folderId });
  if (search) params.set("search", search.slice(0, 200));
  if (pageToken) params.set("pageToken", pageToken);
  const parsed = driveListSchema.safeParse(await requestJson("/google-drive/files?" + params.toString(), signal));
  if (!parsed.success) throw new Error("Google Drive returned an invalid folder listing.");
  return parsed.data;
}

function toAbortError(message: string) {
  return new DOMException(message, "AbortError");
}

export async function importGoogleDriveItem(
  item: GoogleDriveFile,
  targetDirId: string | null,
  options: { signal?: AbortSignal; onProgress?: (event: GoogleDriveProgress) => void } = {},
): Promise<GoogleDriveImportResult> {
  const response = await fetch(apiUrl("/google-drive/import"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/x-ndjson",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ id: item.id, name: item.name, mimeType: item.mimeType, size: item.size }],
      targetDirId,
    }),
    signal: options.signal,
  });

  if (!response.ok) {
    if (options.signal?.aborted || response.status === 499) throw toAbortError("Google Drive import cancelled.");
    throw new Error(await readResponseError(response));
  }
  if (!response.body) throw new Error("Google Drive did not provide an import progress stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: GoogleDriveImportResult | null = null;

  const handleLine = (line: string) => {
    const value = line.trim();
    if (!value) return;
    let event: unknown;
    try {
      event = JSON.parse(value);
    } catch {
      throw new Error("Google Drive returned an invalid progress event.");
    }
    if (typeof event !== "object" || event === null || !("type" in event) || typeof event.type !== "string") {
      throw new Error("Google Drive returned an invalid progress event.");
    }

    if (event.type === "progress") {
      const parsed = progressSchema.safeParse(event);
      if (!parsed.success) throw new Error("Google Drive returned invalid progress details.");
      options.onProgress?.(parsed.data);
    } else if (event.type === "complete") {
      const parsed = completeSchema.safeParse(event);
      if (!parsed.success) throw new Error("Google Drive returned an invalid completion response.");
      result = parsed.data;
    } else if (event.type === "cancelled") {
      throw toAbortError("Google Drive import cancelled.");
    } else if (event.type === "error") {
      const message = "error" in event && typeof event.error === "string" ? event.error : "Google Drive import failed.";
      throw new Error(message);
    } else {
      throw new Error("Google Drive returned an unknown progress event.");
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
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (options.signal?.aborted) throw toAbortError("Google Drive import cancelled.");
    throw error;
  } finally {
    try { await reader.cancel(); } catch { /* The stream may already be closed. */ }
    reader.releaseLock();
  }

  if (!result) throw new Error("Google Drive import ended before the server confirmed completion.");
  return result;
}
