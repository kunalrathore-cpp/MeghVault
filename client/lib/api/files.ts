import { directUpload } from "@/lib/api/direct-upload";
import { validateRename } from "@/lib/files/rename";
import { validateStorageSize } from "@/lib/storage";
import { getCurrentUserProfile } from "@/lib/api/user-profile";
import { validateUploadSize } from "@/lib/upload-limit";
import { z } from "zod";
import { resolveFileUrl } from "@/lib/validation/file-url";
import { byteSizeSchema } from "@/lib/api/byte-size";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";
import { getDirectoryListing } from "@/lib/api/directory";
import { assignRandomFolderColor, folderColorKeys, type FolderColor } from "@/lib/folders/folder-color";
import type { DirectoryItem } from "@/components/files/files.types";

const idPattern = /^[a-f0-9]{24}$/i;
// eslint-disable-next-line no-control-regex -- reject control characters in user input
const invalidName = /[<>:"/\\|?*\x00-\x1f]/;
const shareableUserSearchSchema = z.string().trim().email().max(254);
const treeSchema = z.object({ folders: z.array(z.object({ id: z.string(), name: z.string(), parentDirId: z.string().nullable() })) });
const starredSchema = z.object({ starredIds: z.array(z.string()) });
const starredSourceSchema = z.enum(["meghvault", "google-drive", "google-photos", "github", "instagram"]);
const starredItemSchema = z.object({
  id: z.string().regex(idPattern),
  name: z.string().trim().min(1),
  size: byteSizeSchema.nullish(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  parentDirId: z.string().regex(idPattern).nullable().optional(),
  isDirectory: z.boolean(),
  source: starredSourceSchema.optional(),
  isStarred: z.boolean(),
  starredAt: z.string().optional(),
  color: z.enum(folderColorKeys).optional(),
  itemCount: z.number().int().nonnegative().optional(),
});
const starredItemsSchema = z.object({ files: z.array(starredItemSchema), directories: z.array(starredItemSchema) });
const trashItemSchema = z.object({
  id: z.string().regex(idPattern),
  name: z.string().trim().min(1),
  size: byteSizeSchema.nullish(),
  extension: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  trashedAt: z.string().nullable().optional(),
  originalParentDirId: z.string().regex(idPattern).nullable().optional(),
  originalLocation: z.string().optional(),
  color: z.enum(folderColorKeys).optional(),
  isDirectory: z.boolean(),
  type: z.enum(["file", "directory"]),
  source: starredSourceSchema.optional(),
  isTrashed: z.literal(true),
});
const trashItemsSchema = z.object({ files: z.array(trashItemSchema), directories: z.array(trashItemSchema) });
const trashActionResponseSchema = z.object({ message: z.string(), id: z.string().optional() });
const emptyTrashResponseSchema = z.object({ message: z.string(), deletedFilesCount: z.number().int().nonnegative(), deletedFoldersCount: z.number().int().nonnegative() });
const pathTrailSchema = z.array(z.object({ id: z.string().nullable(), name: z.string() }));
const collaboratorSchema = z.object({
  userId: z.string(), name: z.string().optional(), email: z.string().optional(),
  avatar: z.string().nullable().optional(), role: z.enum(["viewer", "collaborator", "editor"]),
  addedAt: z.string().optional(), isCurrentUser: z.boolean().optional(),
});
const linkSettingsSchema = z.object({
  isEnabled: z.boolean(), shareToken: z.string().nullable().optional(),
  visibility: z.enum(["public", "restricted"]).optional(), expiresAt: z.string().nullable().optional(),
  allowDownload: z.boolean().optional(), isPasswordProtected: z.boolean().optional(), hasPassword: z.boolean().optional(),
});
const shareSettingsSchema = z.object({
  resource: z.object({ id: z.string().optional(), name: z.string().optional(), type: z.string().optional(), extension: z.string().optional(), size: byteSizeSchema.nullish(), source: z.string().optional() }).optional(),
  owner: z.object({ id: z.string().optional(), name: z.string().optional(), email: z.string().optional(), avatar: z.string().nullable().optional(), isCurrentUser: z.boolean().optional() }).optional(),
  collaborators: z.array(collaboratorSchema),
  linkSettings: linkSettingsSchema,
  currentUserRole: z.string().optional(), isOwner: z.boolean().optional(),
});
export type ShareLinkSettings = z.infer<typeof linkSettingsSchema>;
export type ShareSettings = z.infer<typeof shareSettingsSchema>;
export type ShareableUser = { id: string; name: string; email: string; avatar: string | null; isCollaborator: boolean };
export type StarredItemsResponse = z.infer<typeof starredItemsSchema>;
export type TrashItemResponse = z.infer<typeof trashItemSchema>;
export type TrashItemsResponse = z.infer<typeof trashItemsSchema>;

export type MoveFolder = z.infer<typeof treeSchema>["folders"][number];
export type Resource = Pick<DirectoryItem, "id" | "kind" | "name">;
export type UploadProgress = { loaded: number; total: number; percent: number };
export type UploadFileOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
};

function apiUrl(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The file service is not configured.");
  return base + path;
}

function resourcePath(item: Resource) {
  assertId(item.id);
  return (item.kind === "folder" ? "directory" : "file") + "/" + item.id;
}

export function assertId(id: string) {
  if (!idPattern.test(id)) throw new Error("Invalid item identifier.");
}

export async function getFileAccessUrl(id: string, signal?: AbortSignal): Promise<string> {
  assertId(id);
  const path = "/file/" + encodeURIComponent(id);
  const response = await request(path + "?accessUrl=true", { signal });
  if (response.headers.get("Content-Type")?.includes("application/json")) {
    const { url } = z.object({ url: z.string() }).parse(await response.json());
    return resolveFileUrl(url, apiUrl("/"));
  }
  // Legacy local records retain their authenticated media endpoint.
  await response.body?.cancel();
  return apiUrl(path);
}

export function validateName(name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 255 || invalidName.test(trimmed)) {
    throw new Error("Use a name of 1–255 characters without / \\ < > : \" | ? *.");
  }
  return trimmed;
}

async function readError(response: Response) {
  return readApiErrorMessage(response, "The request failed. Please try again.", "Your session expired. Sign in again.");
}

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(apiUrl(path), {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", ...init.headers },
  });
  if (!response.ok) throw new Error(await readError(response));
  return response;
}

async function jsonRequest(path: string, method: string, body: object) {
  const response = await request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json() as Promise<unknown>;
}

export async function createFolder(name: string, parentId: string | null) {
  const clean = validateName(name);
  if (parentId) assertId(parentId);
  const color = assignRandomFolderColor();
  const headerSafe = /^[\x20-\x7e]+$/.test(clean);
  const temporaryName = headerSafe ? clean : "New Folder " + crypto.randomUUID();
  await request("/directory/" + (parentId ?? ""), {
    method: "POST",
    headers: { dirname: temporaryName, foldercolor: color },
  });
  if (!headerSafe) {
    const listing = await getDirectoryListing(parentId);
    const created = listing.items.find((item) => item.kind === "folder" && item.name === temporaryName);
    if (!created) throw new Error("The folder was created but could not be found for renaming. Refresh this location.");
    try { await renameItem(created, clean); }
    catch { throw new Error("The folder was created as " + temporaryName + " but could not be renamed. Rename it from its menu."); }
  }
}

export async function updateFolderColor(folderId: string, color: FolderColor) {
  assertId(folderId);
  if (!folderColorKeys.includes(color)) throw new Error("Choose a color from the available folder palette.");
  await request("/directory/" + folderId + "/color", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ color }),
  });
}

export async function uploadFile(file: File, parentId: string | null, options: UploadFileOptions = {}) {
  const profile = await getCurrentUserProfile(options.signal);
  validateUploadSize(file, profile.maxUploadSize);
  const destinationStorage = parentId ? (await getDirectoryListing(parentId)).uploadStorage : profile.storage;
  validateStorageSize(file, destinationStorage);
  const name = validateName(file.name);
  if (parentId) assertId(parentId);
  await directUpload(file, name, parentId, "file", options);
}

export async function renameItem(item: Resource, name: string) {
  name = validateRename(item, name);
  return jsonRequest("/" + resourcePath(item), "PATCH", item.kind === "folder" ? { newDirName: validateName(name) } : { newFilename: validateName(name) });
}

export async function toggleStar(item: Resource) {
  return jsonRequest("/starred/toggle", "POST", { resourceType: item.kind === "folder" ? "directory" : "file", resourceId: item.id });
}

export async function getStarredIds(signal?: AbortSignal): Promise<string[]> {
  const response = await request("/starred/ids", { signal });
  return starredSchema.parse(await response.json()).starredIds;
}

export async function getStarredItems(signal?: AbortSignal): Promise<StarredItemsResponse> {
  const response = await request("/starred", { signal });
  return starredItemsSchema.parse(await response.json());
}

export async function getTrash(signal?: AbortSignal): Promise<TrashItemsResponse> {
  const response = await request("/trash", { signal });
  return trashItemsSchema.parse(await response.json());
}

function trashResourcePath(item: Pick<DirectoryItem, "id" | "kind">) {
  assertId(item.id);
  return "/trash/" + (item.kind === "folder" ? "directory" : "file") + "/" + item.id;
}

export async function restoreTrashItem(item: Pick<DirectoryItem, "id" | "kind">) {
  const response = await request(trashResourcePath(item) + "/restore", { method: "POST" });
  return trashActionResponseSchema.parse(await response.json());
}

export async function permanentlyDeleteTrashItem(item: Pick<DirectoryItem, "id" | "kind">) {
  const response = await request(trashResourcePath(item), { method: "DELETE" });
  return trashActionResponseSchema.parse(await response.json());
}

export async function emptyTrash() {
  const response = await request("/trash/empty", { method: "DELETE" });
  return emptyTrashResponseSchema.parse(await response.json());
}

export async function moveToTrash(item: Resource) {
  return request("/trash/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id), { method: "POST" });
}

export async function permanentlyDeleteItem(item: Resource) {
  return request("/" + resourcePath(item), { method: "DELETE" });
}

export async function moveItems(items: readonly Resource[], targetId: string | null) {
  if (targetId) assertId(targetId);
  if (!items.length || items.length > 200) throw new Error("Select 1–200 items to move.");
  const response = await jsonRequest("/items/bulk-move", "POST", {
    items: items.map((item) => ({ itemType: item.kind === "folder" ? "directory" : "file", itemId: (assertId(item.id), item.id) })),
    targetDirId: targetId ?? "root",
    conflictResolution: "rename",
  });
  const result = z.object({ movedCount: z.number(), totalCount: z.number(), errors: z.array(z.unknown()).optional() }).parse(response);
  if (result.movedCount !== result.totalCount) throw new Error("Some items could not be moved. Refresh the folder to review the result.");
  return result;
}

export async function getMoveFolders(excludedFolderIds: readonly string[] = [], signal?: AbortSignal): Promise<MoveFolder[]> {
  excludedFolderIds.forEach(assertId);
  const suffix = excludedFolderIds.length ? "?excludeDirIds=" + encodeURIComponent(excludedFolderIds.join(",")) : "";
  const response = await request("/items/folder-tree" + suffix, { signal });
  return treeSchema.parse(await response.json()).folders;
}

export async function getDetails(item: Resource, signal?: AbortSignal) {
  const response = await request("/details/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id), { signal });
  return z.object({
    id: z.string().optional(), name: z.string(), extension: z.string().optional(), resourceType: z.string().optional(),
    isDirectory: z.boolean().optional(), fullPath: z.string().optional(), pathTrail: pathTrailSchema.optional(),
    parentDirId: z.string().nullable().optional(), size: byteSizeSchema.nullish(),
    fileCount: z.number().optional(), folderCount: z.number().optional(),
    createdAt: z.string().optional(), updatedAt: z.string().optional(), isTrashed: z.boolean().optional(),
    trashedAt: z.string().nullable().optional(), isPasswordProtected: z.boolean().optional(),
    sharing: z.object({ isShared: z.boolean(), role: z.string().optional(), collaboratorsCount: z.number().optional(), isPublic: z.boolean().optional(), publicRole: z.string().nullable().optional(), shareToken: z.string().nullable().optional(), collaborators: z.array(z.object({ email: z.string().optional(), role: z.string().optional() })).optional() }).optional(),
    recentActivities: z.array(z.object({ id: z.string(), action: z.string(), createdAt: z.string(), details: z.unknown().optional() })).optional(),
    source: z.string().optional(),
  }).parse(await response.json());
}

export async function getShareSettings(item: Resource, signal?: AbortSignal) {
  const response = await request("/share/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id), { signal });
  return shareSettingsSchema.parse(await response.json());
}

export async function searchShareableUsers(item: Resource, query: string, signal?: AbortSignal): Promise<ShareableUser[]> {
  const email = query.trim();
  if (!shareableUserSearchSchema.safeParse(email).success) return [];
  const params = new URLSearchParams({ q: email, resourceType: item.kind === "folder" ? "directory" : "file", resourceId: (assertId(item.id), item.id) });
  const response = await request("/share/users/search?" + params.toString(), { signal });
  return z.object({ users: z.array(z.object({ id: z.string(), name: z.string(), email: z.string(), avatar: z.string().nullable().optional(), isCollaborator: z.boolean().optional() })) }).parse(await response.json()).users.map((user) => ({ ...user, avatar: user.avatar ?? null, isCollaborator: user.isCollaborator ?? false }));
}

export async function inviteCollaboratorsById(item: Resource, userIds: readonly string[], role: "viewer" | "collaborator") {
  const ids = [...new Set(userIds)];
  if (!ids.length || ids.length > 20) throw new Error("Choose 1–20 people to share with.");
  ids.forEach(assertId);
  const response = await jsonRequest("/share/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id) + "/collaborators", "POST", { userIds: ids, role });
  return z.object({ message: z.string().optional(), collaborators: z.array(collaboratorSchema) }).parse(response);
}

export async function removeCollaborator(item: Resource, userId: string) {
  assertId(userId);
  const response = await request("/share/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id) + "/collaborators/" + userId, { method: "DELETE" });
  return z.object({ message: z.string().optional(), collaborators: z.array(collaboratorSchema) }).parse(await response.json());
}

export async function updateCollaboratorRole(item: Resource, userId: string, role: "viewer" | "collaborator") {
  assertId(userId);
  const response = await jsonRequest("/share/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id) + "/collaborators/" + userId, "PATCH", { role });
  return z.object({ message: z.string().optional(), collaborator: collaboratorSchema }).parse(response);
}

export type ShareLinkPatch = {
  isEnabled?: boolean;
  visibility?: "public" | "restricted";
  expirationOption?: "never" | "1hour" | "1day" | "7days" | "30days";
  allowDownload?: boolean;
  isPasswordProtected?: boolean;
  securityKey?: string;
};

export async function updateShareLinkSettings(item: Resource, patch: ShareLinkPatch): Promise<ShareLinkSettings> {
  const response = await jsonRequest("/share/" + (item.kind === "folder" ? "directory" : "file") + "/" + (assertId(item.id), item.id) + "/link", "PATCH", patch);
  return z.object({ message: z.string().optional(), linkSettings: linkSettingsSchema }).parse(response).linkSettings;
}

async function downloadBlob(path: string, filename: string) {
  const response = await request(path, { headers: { Accept: "*/*" } });
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadItem(item: Resource) {
  const path = "/" + resourcePath(item);
  if (item.kind === "file") {
    const result = await request(path + "?action=download&accessUrl=true");
    if (result.headers.get("Content-Type")?.includes("application/json")) {
      const { url } = z.object({ url: z.string() }).parse(await result.json());
      const anchor = document.createElement("a"); anchor.href = resolveFileUrl(url, apiUrl("/")); anchor.rel = "noreferrer";
      document.body.append(anchor); anchor.click(); anchor.remove(); return;
    }
  }
  await downloadBlob(path + (item.kind === "folder" ? "/download" : "?action=download"), item.kind === "folder" ? item.name + ".zip" : item.name);
}

export async function downloadSelected(items: readonly Resource[]) {
  if (!items.length) return;
  if (items.length === 1) return downloadItem(items[0]);
  const params = new URLSearchParams();
  const files = items.filter((item) => item.kind === "file").map((item) => (assertId(item.id), item.id));
  const dirs = items.filter((item) => item.kind === "folder").map((item) => (assertId(item.id), item.id));
  if (files.length) params.set("files", files.join(","));
  if (dirs.length) params.set("dirs", dirs.join(","));
  await downloadBlob("/items/download-zip?" + params.toString(), "MeghVault-Archive.zip");
}

