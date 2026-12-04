import { storageSummarySchema } from "@/lib/storage";
import { z } from "zod";
import { byteSizeSchema } from "@/lib/api/byte-size";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";
import { folderColorKeys, stableFolderColor } from "@/lib/folders/folder-color";
import type { DirectoryItem, FileSource, FolderSource, VaultFolder } from "@/components/files/files.types";

const sourceSchema = z.enum([
  "meghvault",
  "google-drive",
  "google-photos",
  "github",
  "instagram",
]);

const directoryEntrySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  parentDirId: z.string().nullable().optional(),
  source: sourceSchema.nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  size: byteSizeSchema.nullish(),
  sizeBytes: byteSizeSchema.nullish(),
  itemCount: z.number().int().nonnegative().optional(),
  color: z.enum(folderColorKeys).optional(),
});

const breadcrumbSchema = z.object({ id: z.string().nullable(), name: z.string().min(1) });

const directoryListingSchema = z.object({
  uploadStorage: storageSummarySchema.optional(),
  files: z.array(directoryEntrySchema),
  directories: z.array(directoryEntrySchema),
  id: z.string().optional(),
  name: z.string().optional(),
  parentDirId: z.string().nullable().optional(),
  source: sourceSchema.nullable().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  size: byteSizeSchema.nullish(),
  sizeBytes: byteSizeSchema.nullish(),
  color: z.enum(folderColorKeys).optional(),
  breadcrumbs: z.array(breadcrumbSchema).optional(),
});

export type DirectoryBreadcrumb = z.infer<typeof breadcrumbSchema>;

const fallbackSource = "meghvault" as const;

export class DirectoryLoadError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "DirectoryLoadError";
  }
}

function asFileSource(source: z.infer<typeof sourceSchema> | null | undefined): FileSource {
  return source ?? fallbackSource;
}

function asFolderSource(source: z.infer<typeof sourceSchema> | null | undefined): FolderSource {
  // Google Photos imports individual media items, never folders.
  if (!source || source === "google-photos") return fallbackSource;
  return source;
}

function toDirectoryItems(payload: z.infer<typeof directoryListingSchema>): DirectoryItem[] {
  const folders: DirectoryItem[] = payload.directories.map((directory) => ({
    id: directory.id,
    kind: "folder",
    parentId: directory.parentDirId ?? null,
    name: directory.name,
    source: asFolderSource(directory.source),
    color: directory.color ?? stableFolderColor(directory.id),
    itemCount: directory.itemCount,
    sizeBytes: directory.sizeBytes ?? directory.size ?? undefined,
    modifiedAt: directory.updatedAt ?? directory.createdAt ?? "",
  }));

  const files: DirectoryItem[] = payload.files.map((file) => ({
    id: file.id,
    kind: "file",
    parentId: file.parentDirId ?? null,
    name: file.name,
    source: asFileSource(file.source),
    modifiedAt: file.updatedAt ?? file.createdAt ?? "",
    sizeBytes: file.sizeBytes ?? file.size ?? undefined,
  }));

  return [...folders, ...files];
}

export async function getDirectoryListing(directoryId: string | null, signal?: AbortSignal) {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) throw new Error("The file service is not configured.");
  if (directoryId && !/^[a-f\d]{24}$/i.test(directoryId)) {
    throw new DirectoryLoadError(404, "That folder link is not valid.");
  }

  const path = directoryId
    ? `/directory/${encodeURIComponent(directoryId)}`
    : "/directory/";
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new DirectoryLoadError(response.status, apiErrorMessageFromPayload(
      response.status,
      body,
      "We could not load this folder. Please try again.",
      "Your session has expired. Sign in again to view your files.",
    ));
  }

  const parsed = directoryListingSchema.safeParse(body);
  if (!parsed.success) {
    throw new Error("The file service returned an unexpected folder listing.");
  }

  const data = parsed.data;
  const resolvedDirectoryId = data.id ?? directoryId ?? null;
  const currentDirectory: VaultFolder | null = resolvedDirectoryId && /^[a-f\d]{24}$/i.test(resolvedDirectoryId)
    ? {
        id: resolvedDirectoryId,
        kind: "folder",
        parentId: directoryId ? data.parentDirId ?? null : null,
        name: directoryId ? data.name ?? "Folder" : "My Drive",
        source: asFolderSource(data.source),
        color: data.color ?? stableFolderColor(resolvedDirectoryId),
        sizeBytes: data.sizeBytes ?? data.size ?? undefined,
        modifiedAt: data.updatedAt ?? data.createdAt ?? "",
      }
    : null;
  const breadcrumbs = data.breadcrumbs?.length
    ? data.breadcrumbs.map((crumb, index) => index === 0 && crumb.id === null ? { ...crumb, name: "My Drive" } : crumb)
    : directoryId && data.name
      ? [{ id: null, name: "My Drive" }, { id: directoryId, name: data.name }]
      : [{ id: null, name: "My Drive" }];

  return { items: toDirectoryItems(data), currentDirectory, breadcrumbs, uploadStorage: data.uploadStorage };
}
