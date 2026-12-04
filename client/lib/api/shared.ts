import { z } from "zod";
import { resolveFileUrl } from "@/lib/validation/file-url";
import { validateRename } from "@/lib/files/rename";
import { byteSizeSchema } from "@/lib/api/byte-size";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const ownerSchema = z.object({
  id: z.string().optional().default(""),
  name: z.string().optional().default("Owner"),
  email: z.string().optional().default(""),
  avatar: z.string().nullable().optional().default(null),
});

const sharedAssetSchema = z.object({
  id: objectId,
  name: z.string().min(1),
  type: z.enum(["file", "directory"]).optional(),
  isDirectory: z.boolean().optional(),
  size: byteSizeSchema.nullish(),
  extension: z.string().optional(),
  source: z.string().optional(),
  role: z.enum(["viewer", "collaborator"]).catch("viewer"),
  sharedAt: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  isPasswordProtected: z.boolean().optional().default(false),
  isUnlocked: z.boolean().optional().default(false),
  shareToken: z.string().nullable().optional().default(null),
  owner: ownerSchema.optional().default({ id: "", name: "Owner", email: "", avatar: null }),
});

const sharedListSchema = z.object({
  files: z.array(sharedAssetSchema),
  directories: z.array(sharedAssetSchema),
});

const directoryEntrySchema = z.object({
  id: objectId,
  name: z.string().min(1),
  size: byteSizeSchema.nullish(),
  sizeBytes: byteSizeSchema.nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  extension: z.string().optional(),
  source: z.string().optional(),
});

const directoryContentsSchema = z.object({
  files: z.array(directoryEntrySchema),
  directories: z.array(directoryEntrySchema),
});

const unlockResultSchema = z.object({
  verified: z.boolean(),
  authTicket: z.string().optional(),
  message: z.string().optional(),
});

const publicChildSchema = z.object({
  id: objectId,
  name: z.string().min(1),
  extension: z.string().optional().default(""),
  size: byteSizeSchema.optional().default(0),
  source: z.string().optional().default("meghvault"),
  isDirectory: z.boolean().optional(),
  type: z.enum(["file", "directory"]).optional(),
});

const publicShareInfoSchema = z.discriminatedUnion("requiresPassword", [
  z.object({
    requiresPassword: z.literal(true),
    resourceName: z.string(),
    resourceType: z.enum(["file", "directory"]),
    ownerName: z.string(),
    visibility: z.string().optional(),
  }),
  z.object({
    requiresPassword: z.literal(false),
    currentUserRole: z.enum(["owner", "admin", "collaborator", "viewer"]).nullable(),
    isLoggedIn: z.boolean(),
    resource: z.object({
      id: objectId,
      rootId: objectId,
      name: z.string().min(1),
      type: z.enum(["file", "directory"]),
      extension: z.string().optional().default(""),
      size: byteSizeSchema.optional().default(0),
      source: z.string().optional().default("meghvault"),
      createdAt: z.string().optional(),
    }),
    owner: z.object({
      name: z.string().optional().default("Owner"),
      avatar: z.string().nullable().optional().default(null),
    }),
    linkSettings: z.object({
      shareToken: z.string(),
      visibility: z.enum(["public", "restricted"]),
      allowDownload: z.boolean().optional().default(true),
      expiresAt: z.string().nullable().optional().default(null),
    }),
    directoryContents: z.object({
      currentDirectory: z.object({ id: objectId, name: z.string(), isRoot: z.boolean() }),
      directories: z.array(publicChildSchema),
      files: z.array(publicChildSchema),
      breadcrumbs: z.array(z.object({ id: objectId, name: z.string() })),
    }).nullable(),
  }),
]);

export type SharedRole = "viewer" | "collaborator";
export type SharedAsset = {
  id: string;
  name: string;
  kind: "file" | "folder";
  sizeBytes: number | string;
  source: string;
  role: SharedRole;
  sharedAt: string;
  createdAt: string;
  updatedAt: string;
  isPasswordProtected: boolean;
  isUnlocked: boolean;
  shareToken: string | null;
  owner: { id: string; name: string; email: string; avatar: string | null };
};

export class SharedRequestError extends Error {
  readonly status: number;
  readonly requiresPassword: boolean;
  readonly requiresAuth: boolean;
  readonly shareToken: string | null;

  constructor(message: string, status: number, requiresPassword = false, shareToken: string | null = null, requiresAuth = false) {
    super(message);
    this.name = "SharedRequestError";
    this.status = status;
    this.requiresPassword = requiresPassword;
    this.shareToken = shareToken;
    this.requiresAuth = requiresAuth;
  }
}

function getApiUrl(path: string) {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) throw new Error("The file service is not configured.");
  return `${baseUrl}${path}`;
}

async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
  const response = await fetch(getApiUrl(path), {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", ...init.headers },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const bodyRecord = typeof body === "object" && body !== null ? body as Record<string, unknown> : {};
    const message = apiErrorMessageFromPayload(
      response.status,
      bodyRecord,
      "The shared item request could not be completed.",
    );
    throw new SharedRequestError(
      message,
      response.status,
      bodyRecord.requiresPassword === true,
      typeof bodyRecord.shareToken === "string" ? bodyRecord.shareToken : null,
      bodyRecord.requiresAuth === true,
    );
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new Error("The file service returned an unexpected sharing response.");
  return parsed.data;
}

function normalizeAsset(asset: z.infer<typeof sharedAssetSchema>, kind: SharedAsset["kind"]): SharedAsset {
  const dateFallback = asset.createdAt ?? asset.sharedAt ?? asset.updatedAt ?? "";
  return {
    id: asset.id,
    name: asset.name,
    kind,
    sizeBytes: asset.size ?? 0,
    source: asset.source ?? "meghvault",
    role: asset.role,
    sharedAt: asset.sharedAt ?? dateFallback,
    createdAt: asset.createdAt ?? dateFallback,
    updatedAt: asset.updatedAt ?? asset.createdAt ?? dateFallback,
    isPasswordProtected: asset.isPasswordProtected,
    isUnlocked: asset.isUnlocked,
    shareToken: asset.shareToken,
    owner: {
      id: asset.owner.id,
      name: asset.owner.name,
      email: asset.owner.email,
      avatar: asset.owner.avatar,
    },
  };
}

export async function getSharedWithMe(signal?: AbortSignal): Promise<SharedAsset[]> {
  const result = await request("/share/shared-with-me", sharedListSchema, { signal });
  return [
    ...result.directories.map((directory) => normalizeAsset(directory, "folder")),
    ...result.files.map((file) => normalizeAsset(file, "file")),
  ];
}

export type PublicShareInfo = z.infer<typeof publicShareInfoSchema>;

export function getPublicShareInfo(token: string, subDirId?: string | null, ticket?: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (subDirId) params.set("subDirId", subDirId);
  if (ticket) params.set("ticket", ticket);
  const query = params.size ? `?${params.toString()}` : "";
  return request(`/share/public/${encodeURIComponent(token)}${query}`, publicShareInfoSchema, { signal });
}

export function verifyPublicSharePassword(token: string, password: string) {
  const normalizedPassword = password.trim();
  if (!normalizedPassword) throw new Error("Enter the security key to unlock this item.");
  return request(`/share/public/${encodeURIComponent(token)}/verify-password`, unlockResultSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: normalizedPassword }),
  });
}

export function getPublicShareStreamUrl(token: string, options: { fileId?: string; ticket?: string | null; action?: "download" } = {}) {
  const params = new URLSearchParams();
  if (options.action) params.set("action", options.action);
  if (options.ticket) params.set("ticket", options.ticket);
  const filePath = options.fileId ? `/stream/${encodeURIComponent(options.fileId)}` : "/stream";
  const query = params.size ? `?${params.toString()}` : "";
  return getApiUrl(`/share/public/${encodeURIComponent(token)}${filePath}${query}`);
}

export function getPublicShareFolderDownloadUrl(token: string, ticket?: string | null, directoryId?: string) {
  const params = new URLSearchParams();
  if (ticket) params.set("ticket", ticket);
  if (directoryId && objectId.safeParse(directoryId).success) params.set("directoryId", directoryId);
  const query = params.size ? `?${params.toString()}` : "";
  return getApiUrl(`/share/public/${encodeURIComponent(token)}/download${query}`);
}

export function importPublicSharedAsset(kind: "file" | "directory", id: string, ticket?: string | null) {
  if (!objectId.safeParse(id).success) throw new Error("That shared item is not valid.");
  const params = new URLSearchParams();
  if (ticket) params.set("ticket", ticket);
  const query = params.size ? `?${params.toString()}` : "";
  return request(
    `/share/${kind}/${encodeURIComponent(id)}/import-to-root${query}`,
    z.object({ message: z.string().optional() }).passthrough(),
    { method: "POST", headers: ticket ? { "x-share-ticket": ticket } : undefined },
  );
}

export async function getSharedDirectoryContents(
  directoryId: string,
  inherited: Pick<SharedAsset, "role" | "owner" | "shareToken">,
  ticket?: string,
  signal?: AbortSignal,
) {
  if (!objectId.safeParse(directoryId).success) throw new Error("That shared folder link is not valid.");
  const payload = await request(`/directory/${encodeURIComponent(directoryId)}`, directoryContentsSchema, {
    signal,
    headers: ticket ? { "x-share-ticket": ticket } : undefined,
  });
  return [
    ...payload.directories.map((item) => normalizeAsset(sharedAssetSchema.parse({
      ...item,
      role: inherited.role,
      owner: inherited.owner,
      shareToken: inherited.shareToken,
    }), "folder")),
    ...payload.files.map((item) => normalizeAsset(sharedAssetSchema.parse({
      ...item,
      role: inherited.role,
      owner: inherited.owner,
      shareToken: inherited.shareToken,
    }), "file")),
  ];
}

export async function unlockSharedAsset(resource: SharedAsset, password: string, shareToken = resource.shareToken) {
  const normalizedPassword = password.trim();
  if (!normalizedPassword) throw new Error("Enter the security key to unlock this item.");

  const path = shareToken
    ? `/share/public/${encodeURIComponent(shareToken)}/verify-password`
    : `/share/${resource.kind === "folder" ? "directory" : "file"}/${encodeURIComponent(resource.id)}/unlock`;
  return request(path, unlockResultSchema, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: normalizedPassword }),
  });
}

export async function importSharedAsset(resource: SharedAsset, ticket?: string) {
  return request(
    `/share/${resource.kind === "folder" ? "directory" : "file"}/${encodeURIComponent(resource.id)}/import-to-root`,
    z.object({ message: z.string().optional() }).passthrough(),
    {
      method: "POST",
      headers: ticket ? { "x-share-ticket": ticket } : undefined,
    },
  );
}

export async function renameSharedAsset(resource: SharedAsset, newName: string, ticket?: string) {
  const normalizedName = validateRename(resource, newName);
  if (!normalizedName || normalizedName.length > 180) throw new Error("Enter a name between 1 and 180 characters.");
  const path = `/${resource.kind === "folder" ? "directory" : "file"}/${encodeURIComponent(resource.id)}`;
  const response = await fetch(getApiUrl(path), {
    method: "PATCH",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(ticket ? { "x-share-ticket": ticket } : {}),
    },
    body: JSON.stringify(resource.kind === "folder" ? { newDirName: normalizedName } : { newFilename: normalizedName }),
  });
  if (!response.ok) await throwSharedResponse(response, `Could not rename “${resource.name}”.`);
}

export async function downloadSharedFile(resource: SharedAsset, ticket?: string) {
  if (resource.kind !== "file") throw new Error("Only files can be downloaded this way.");
  const response = await fetchSharedFile(resource, ticket, undefined, true);
  if (!response.ok) await throwSharedResponse(response, "The shared file could not be downloaded.");
  triggerBlobDownload(await response.blob(), resource.name);
}

export async function getSharedPreviewBlob(resource: SharedAsset, ticket?: string, signal?: AbortSignal) {
  if (resource.kind !== "file") throw new Error("Only files can be previewed.");
  const response = await fetchSharedFile(resource, ticket, signal);
  if (!response.ok) await throwSharedResponse(response, "The shared file preview could not be loaded.");
  return response.blob();
}

async function fetchSharedFile(resource: SharedAsset, ticket?: string, signal?: AbortSignal, download = false) {
  const params = new URLSearchParams({ accessUrl: "true", ...(download ? { action: "download" } : {}) });
  const response = await fetch(getApiUrl(`/file/${encodeURIComponent(resource.id)}/${encodeURIComponent(resource.name)}?${params}`), {
    credentials: "include",
    cache: "no-store",
    headers: ticket ? { "x-share-ticket": ticket } : undefined,
    signal,
  });
  if (!response.ok) await throwSharedResponse(response, "The shared file could not be loaded.");
  if (!response.headers.get("content-type")?.includes("application/json")) return response;
  const { url } = z.object({ url: z.string() }).parse(await response.json());
  const target = new URL(resolveFileUrl(url, getApiUrl("/")));
  const isApi = target.origin === new URL(getApiUrl("/")).origin;
  return fetch(target, { credentials: isApi ? "include" : "omit", headers: isApi && ticket ? { "x-share-ticket": ticket } : undefined, signal });
}

export async function downloadSharedFolder(resource: SharedAsset, ticket?: string) {
  if (resource.kind !== "folder") throw new Error("Only folders can be downloaded as an archive.");
  const response = await fetch(getApiUrl(`/directory/${encodeURIComponent(resource.id)}/download`), {
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/zip", ...(ticket ? { "x-share-ticket": ticket } : {}) },
  });
  if (!response.ok) await throwSharedResponse(response, `The shared folder “${resource.name}” could not be downloaded.`);
  triggerBlobDownload(await response.blob(), `${resource.name || "Folder"}.zip`);
}

async function throwSharedResponse(response: Response, fallbackMessage: string): Promise<never> {
  const body: unknown = await response.json().catch(() => null);
  const values = typeof body === "object" && body !== null ? body as Record<string, unknown> : {};
  const message = typeof values.message === "string" ? values.message : typeof values.error === "string" ? values.error : fallbackMessage;
  throw new SharedRequestError(message, response.status, values.requiresPassword === true, typeof values.shareToken === "string" ? values.shareToken : null);
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename || "download";
  anchor.hidden = true;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2_000);
}
