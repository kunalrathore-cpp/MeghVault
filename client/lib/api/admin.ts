import { directUpload } from "@/lib/api/direct-upload";
import { storageSummarySchema, validateStorageSize } from "@/lib/storage";
import { getCurrentUserProfile } from "@/lib/api/user-profile";
import { validateUploadSize } from "@/lib/upload-limit";
import { z } from "zod";
import { byteSizeSchema } from "@/lib/api/byte-size";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";

const statsSchema = z.object({
  totalUsers: z.number().nonnegative(),
  activeUsers: z.number().nonnegative(),
  adminsCount: z.number().nonnegative(),
});

const userSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string().email(),
  avatar: z.string().nullish(),
  role: z.enum(["Admin", "User"]),
  status: z.enum(["Active", "Logged Out"]),
  isCurrentUser: z.boolean().optional().default(false),
  canDelete: z.boolean().optional().default(false),
  createdAt: z.string().nullish(),
  authProvider: z.unknown().optional(),
});

const usersPageSchema = z.object({
  users: z.array(userSchema),
  totalCount: z.number().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
});

const storageUserSchema = userSchema.pick({ id: true, name: true, email: true, avatar: true, role: true, createdAt: true });
const storageResponseSchema = z.object({
  storage: storageSummarySchema.optional(),
  user: storageUserSchema,
  currentDirectoryId: z.string(),
  currentDirectoryName: z.string(),
  breadcrumbs: z.array(z.object({ id: z.string(), name: z.string() })),
  directories: z.array(z.object({
    id: z.string(), name: z.string(), createdAt: z.string().nullish(), updatedAt: z.string().nullish(),
    isDirectory: z.literal(true), type: z.literal("directory"), color: z.string().optional(), size: byteSizeSchema.nullish(), itemCount: z.number().int().nonnegative().nullish(),
  })),
  files: z.array(z.object({
    id: z.string(), name: z.string(), size: byteSizeSchema.nullish(), extension: z.string().nullish(),
    createdAt: z.string().nullish(), updatedAt: z.string().nullish(), isDirectory: z.literal(false), type: z.literal("file"),
  })),
});
export type AdminUsersPageParams = {
  page: number;
  limit: number;
  role: "all" | "Admin" | "User";
  status: "all" | "active" | "inactive";
  search: string;
};

export class AdminApiError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterMs: number, readonly reason?: string) {
    super(message);
    this.name = "AdminApiError";
  }
}

function endpoint(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The admin service is not configured.");
  return `${base}/admin${path}`;
}

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(endpoint(path), {
    ...init,
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", ...init.headers },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const errorBody = body && typeof body === "object" ? body : null;
    const serverMessage = apiErrorMessageFromPayload(
      response.status,
      errorBody,
      "The administrative request failed. Please try again.",
    );
    const reason = errorBody && "reason" in errorBody && typeof errorBody.reason === "string"
      ? errorBody.reason
      : undefined;
    const retryAfterSeconds = Number(response.headers.get("Retry-After"));
    const retryAfterMs = Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0
      ? Math.min(retryAfterSeconds * 1000, 30_000)
      : 1_000;
    const message = serverMessage !== "The administrative request failed. Please try again."
      ? serverMessage
      : response.status === 429
        ? reason === "CONCURRENCY_LIMIT_EXCEEDED"
          ? "A folder request is still finishing. Wait a moment, then retry."
          : reason === "TOKEN_BUCKET_EXHAUSTED"
            ? "Too many folder requests were made in a short time. Wait a moment, then retry."
            : "Storage is temporarily busy. Wait a moment, then retry."
        : response.status >= 500
          ? "The storage service is temporarily unavailable. Please try again."
          : serverMessage;
    throw new AdminApiError(message, response.status, retryAfterMs, reason);
  }
  return body;
}

export async function getAdminStats(signal?: AbortSignal) {
  return statsSchema.parse(await request("/stats", { signal }));
}

const r2StorageSchema = z.object({ storage: z.object({
  payloadInBytes: z.string().regex(/^\d+$/), metadataInBytes: z.string().regex(/^\d+$/), totalInBytes: z.string().regex(/^\d+$/),
  objectCount: z.number().int().nonnegative(), pendingUploads: z.number().int().nonnegative(), reportedAt: z.string().datetime({ offset: true }), fetchedAt: z.string().datetime(), stale: z.boolean(),
}) });
export async function getAdminR2Storage(signal?: AbortSignal) {
  return r2StorageSchema.parse(await request("/storage-usage", { signal })).storage;
}

export async function getAdminUsers(params: AdminUsersPageParams, signal?: AbortSignal) {
  const search = new URLSearchParams({
    page: String(params.page),
    limit: String(params.limit),
    role: params.role,
    status: params.status,
  });
  if (params.search.trim()) search.set("search", params.search.trim());
  return usersPageSchema.parse(await request(`/users/page?${search}`, { signal }));
}

export async function getAdminUser(userId: string, signal?: AbortSignal) {
  return userSchema.parse(await request(`/users/${encodeURIComponent(userId)}`, { signal }));
}

export async function getAdminUserStorage(userId: string, directoryId: string, signal?: AbortSignal) {
  const query = directoryId && directoryId !== "root" ? `?dirId=${encodeURIComponent(directoryId)}` : "";
  return storageResponseSchema.parse(await request(`/users/${encodeURIComponent(userId)}/storage${query}`, { signal }));
}

export async function createAdminFolder(userId: string, directoryId: string, name: string) {
  return request(`/users/${encodeURIComponent(userId)}/storage/folder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parentId: directoryId === "root" ? null : directoryId }),
  });
}

export async function uploadAdminFile(userId: string, directoryId: string, file: File) {
  validateUploadSize(file, (await getCurrentUserProfile()).maxUploadSize);
  validateStorageSize(file, (await getAdminUserStorage(userId, directoryId)).storage);
  return directUpload(file, file.name, directoryId === "root" ? null : directoryId, "file", { targetUserId: userId });
}

export async function updateAdminUserRole(userId: string, role: "Admin" | "User") {
  return request(`/users/${encodeURIComponent(userId)}/role`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role }),
  });
}

export async function logoutAdminUser(userId: string) {
  return request(`/users/${encodeURIComponent(userId)}/logout`, { method: "POST" });
}

export async function deleteAdminUser(userId: string) {
  return request(`/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
}
