import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";

const authUrlSchema = z.object({ url: z.string().url() });
const connectionSchema = z.object({
  connected: z.boolean(),
  username: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  avatar: z.string().url().nullable().optional(),
  connectedAt: z.string().nullable().optional(),
});
const repositorySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(256),
  fullName: z.string().min(1).max(512),
  owner: z.string().min(1).max(256),
  isPrivate: z.boolean(),
  isFork: z.boolean(),
  description: z.string().max(2_000),
  defaultBranch: z.string().min(1).max(256),
  language: z.string().max(128).nullable(),
  stars: z.number().int().nonnegative(),
  forks: z.number().int().nonnegative(),
  sizeKb: z.number().nonnegative(),
  updatedAt: z.string().optional(),
  htmlUrl: z.string().url(),
});
const repositoryListSchema = z.object({
  repos: z.array(repositorySchema),
  total: z.number().int().nonnegative().optional(),
  hasMore: z.boolean().optional(),
});
const progressSchema = z.object({
  type: z.literal("progress"),
  rootFolder: z.string().optional(),
  currentFolder: z.string().optional(),
  folderPath: z.string().optional(),
  activeFile: z.object({ name: z.string().optional(), folderPath: z.string().optional() }).nullable().optional(),
  activeFiles: z.array(z.object({ name: z.string().optional(), folderPath: z.string().optional() }).passthrough()).optional(),
  completed: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative().optional(),
  waiting: z.number().int().nonnegative().optional(),
  percent: z.number().min(0).max(100).optional(),
}).passthrough();
const completeSchema = z.object({
  type: z.literal("complete"),
  success: z.boolean(),
  importedCount: z.number().int().nonnegative().optional(),
  failedItems: z.array(z.object({ id: z.string().optional(), name: z.string().optional(), error: z.string().optional() }).passthrough()).optional(),
}).passthrough();

export type GithubConnection = z.infer<typeof connectionSchema>;
export type GithubRepository = z.infer<typeof repositorySchema>;
export type GithubImportFormat = "folder" | "zip";
export type GithubImportSelection = {
  id: string;
  name: string;
  fullName: string;
  owner: string;
  defaultBranch: string;
  branch: string;
  format: GithubImportFormat;
  sizeKb?: number;
};
export type GithubProgress = z.infer<typeof progressSchema>;
export type GithubImportResult = z.infer<typeof completeSchema>;

function apiUrl(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The file service is not configured.");
  return base + path;
}

async function readResponseError(response: Response) {
  return readApiErrorMessage(response, "GitHub could not complete the request. Please try again.");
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

export async function getGithubAuthUrl(signal?: AbortSignal) {
  const parsed = authUrlSchema.safeParse(await requestJson("/github/auth-url", signal));
  if (!parsed.success) throw new Error("The GitHub authorization response was invalid.");
  const url = new URL(parsed.data.url);
  if (url.protocol !== "https:" || url.hostname !== "github.com" || !url.pathname.startsWith("/login/oauth/authorize")) {
    throw new Error("GitHub returned an unexpected authorization address.");
  }
  return url.href;
}

/** The schema deliberately omits legacy credential fields from the server response. */
export async function getGithubStatus(signal?: AbortSignal): Promise<GithubConnection> {
  const parsed = connectionSchema.safeParse(await requestJson("/github/status", signal));
  if (!parsed.success) throw new Error("The GitHub connection status was invalid.");
  return parsed.data;
}

export async function disconnectGithub(signal?: AbortSignal) {
  const response = await fetch(apiUrl("/github/disconnect"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(await readResponseError(response));
}

export async function listGithubRepositories(
  { page = 1, perPage = 100, search = "" }: { page?: number; perPage?: number; search?: string } = {},
  signal?: AbortSignal,
) {
  const safePage = Number.isSafeInteger(page) && page > 0 ? page : 1;
  const safePerPage = Number.isSafeInteger(perPage) ? Math.min(100, Math.max(1, perPage)) : 100;
  const params = new URLSearchParams({ page: String(safePage), perPage: String(safePerPage), type: "all" });
  const safeSearch = search.trim().slice(0, 120);
  if (safeSearch) params.set("search", safeSearch);
  const parsed = repositoryListSchema.safeParse(await requestJson(`/github/repos?${params}`, signal));
  if (!parsed.success) throw new Error("GitHub returned an invalid repository list.");
  return { ...parsed.data, page: safePage };
}

export async function importGithubRepository(
  repository: GithubImportSelection,
  targetDirId: string | null,
  options: { signal?: AbortSignal; onProgress?: (event: GithubProgress) => void } = {},
): Promise<GithubImportResult> {
  const safeRepository = {
    id: repository.id,
    name: repository.name,
    repo: repository.name,
    fullName: repository.fullName,
    owner: repository.owner,
    branch: repository.branch || repository.defaultBranch,
    defaultBranch: repository.defaultBranch,
    format: repository.format,
  };
  const response = await fetch(apiUrl("/github/import"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/x-ndjson", "Content-Type": "application/json" },
    body: JSON.stringify({ repos: [safeRepository], targetDirId, format: repository.format }),
    signal: options.signal,
  });
  if (!response.ok) {
    if (options.signal?.aborted || response.status === 499) throw new DOMException("GitHub import cancelled.", "AbortError");
    throw new Error(await readResponseError(response));
  }
  if (!response.body) throw new Error("GitHub did not provide an import progress stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: GithubImportResult | null = null;
  const handleLine = (line: string) => {
    if (!line.trim()) return;
    let value: unknown;
    try { value = JSON.parse(line); }
    catch { throw new Error("GitHub returned an invalid progress event."); }
    if (!value || typeof value !== "object" || !("type" in value) || typeof value.type !== "string") {
      throw new Error("GitHub returned an invalid progress event.");
    }
    if (value.type === "progress") {
      const parsed = progressSchema.safeParse(value);
      if (!parsed.success) throw new Error("GitHub returned invalid progress details.");
      options.onProgress?.(parsed.data);
    } else if (value.type === "complete") {
      const parsed = completeSchema.safeParse(value);
      if (!parsed.success) throw new Error("GitHub returned an invalid completion response.");
      result = parsed.data;
    } else if (value.type === "cancelled") {
      throw new DOMException("GitHub import cancelled.", "AbortError");
    } else if (value.type === "error") {
      throw new Error("error" in value && typeof value.error === "string" ? value.error.slice(0, 500) : "GitHub repository import failed.");
    } else {
      throw new Error("GitHub returned an unknown progress event.");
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
    if (options.signal?.aborted) throw new DOMException("GitHub import cancelled.", "AbortError");
    throw error;
  } finally {
    try { await reader.cancel(); } catch { /* Stream may already be closed. */ }
    reader.releaseLock();
  }
  if (!result) throw new Error("GitHub import ended before the server confirmed completion.");
  return result;
}
