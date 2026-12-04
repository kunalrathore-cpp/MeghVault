import { z } from "zod";
import { byteSizeSchema } from "@/lib/api/byte-size";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";

const activitySchema = z.object({
  id: z.string(),
  action: z.enum(["upload", "view", "download", "rename", "share", "star", "restore", "trash", "import", "move", "color"]),
  resourceType: z.enum(["file", "directory"]),
  resourceId: z.string(),
  createdAt: z.string(),
  status: z.enum(["active", "trashed", "deleted"]),
  name: z.string(),
  extension: z.string().nullish(),
  size: byteSizeSchema.nullish(),
  source: z.string().nullish(),
  previousName: z.string().nullish(),
  sharedWithEmail: z.string().nullish(),
  parentDirId: z.string().nullish(),
  folderColor: z.string().nullish(),
});
const responseSchema = z.object({ activities: z.array(activitySchema), totalCount: z.number(), page: z.number(), limit: z.number() });
export type RecentActivityRecord = z.infer<typeof activitySchema>;

function endpoint(path: string) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The activity service is not configured.");
  return base + path;
}

async function checked(response: Response) {
  if (response.ok) return response;
  throw new Error(await readApiErrorMessage(response, "The activity request failed. Please try again."));
}

export async function getRecentActivities(page: number, signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(page), limit: "100" });
  const response = await checked(await fetch(endpoint("/recent?" + params), { credentials: "include", cache: "no-store", signal }));
  return responseSchema.parse(await response.json());
}

export async function clearRecentActivities() {
  await checked(await fetch(endpoint("/recent/clear"), { method: "DELETE", credentials: "include", cache: "no-store" }));
}
