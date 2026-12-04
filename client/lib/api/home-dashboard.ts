import { z } from "zod";
import { byteSizeSchema } from "@/lib/api/byte-size";
import type { VaultFile, VaultFolder } from "@/components/files/files.types";
import { getApiBaseUrl } from "@/lib/auth/config";
import { apiErrorMessageFromPayload } from "@/lib/api/api-error";
import { folderColorKeys, stableFolderColor } from "@/lib/folders/folder-color";

const fileSourceSchema = z.enum(["meghvault", "google-drive", "google-photos", "github", "instagram"]);
const dashboardResponseSchema = z.object({
  stats: z.object({
    rootFileCount: z.number().int().nonnegative(),
    sharedFileCount: z.number().int().nonnegative(),
    recentActivityCount: z.number().int().nonnegative(),
  }),
  folders: z.array(z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    kind: z.literal("folder"),
    parentId: z.string().nullable(),
    name: z.string().min(1),
    source: fileSourceSchema,
    color: z.enum(folderColorKeys).optional(),
    sizeBytes: byteSizeSchema.optional(),
    itemCount: z.number().int().nonnegative(),
    modifiedAt: z.string(),
  })),
  recentFiles: z.array(z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    kind: z.literal("file"),
    name: z.string().min(1),
    parentId: z.string().regex(/^[a-f\d]{24}$/i).nullable(),
    source: fileSourceSchema,
    sizeBytes: byteSizeSchema.optional(),
    modifiedAt: z.string(),
    lastActivityAt: z.string(),
  })),
});

export type HomeDashboardSummary = {
  stats: z.infer<typeof dashboardResponseSchema>["stats"];
  folders: VaultFolder[];
  recentFiles: (VaultFile & { lastActivityAt: string })[];
};

export async function getHomeDashboardSummary(signal?: AbortSignal): Promise<HomeDashboardSummary> {
  const apiBaseUrl = getApiBaseUrl();
  if (!apiBaseUrl) throw new Error("The dashboard service is not configured.");

  const response = await fetch(apiBaseUrl + "/dashboard", {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(apiErrorMessageFromPayload(response.status, body, "Could not load your dashboard. Please try again."));
  }

  const parsed = dashboardResponseSchema.safeParse(body);
  if (!parsed.success) throw new Error("The dashboard service returned unexpected data.");

  return {
    stats: parsed.data.stats,
    folders: parsed.data.folders.map((folder) => ({
      ...folder,
      source: folder.source === "google-photos" ? "meghvault" : folder.source,
      color: folder.color ?? stableFolderColor(folder.id),
    })),
    recentFiles: parsed.data.recentFiles,
  };
}
