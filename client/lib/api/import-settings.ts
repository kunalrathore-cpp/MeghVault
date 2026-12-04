import { z } from "zod";
import { getApiBaseUrl } from "@/lib/auth/config";
import { readApiErrorMessage } from "@/lib/api/api-error";

const providersSchema = z.object({ "google-drive": z.boolean(), "google-photos": z.boolean(), github: z.boolean() });
const availabilitySchema = z.object({ enabled: z.boolean(), providers: providersSchema, message: z.string(), bandwidth: z.object({
  maximumInBytes: z.string().regex(/^\d+$/), usedInBytes: z.string().regex(/^\d+$/), availableInBytes: z.string().regex(/^\d+$/),
  resetsAt: z.string().datetime(), canImport: z.boolean(), message: z.string(),
}) });
const adminSchema = z.object({ settings: z.object({
  enabled: z.boolean(), providers: providersSchema, message: z.string(), revision: z.number().int().nonnegative(),
  updatedAt: z.string().datetime(), updatedBy: z.string().nullable(), emergencyDisabled: z.boolean(),
}) });
export type AdminImportSettings = z.infer<typeof adminSchema>["settings"];
export const importSettingsQueryKeys = { admin: ["admin", "import-settings"] as const, availability: ["imports", "availability"] as const };

export class ImportSettingsApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = "ImportSettingsApiError"; }
}
async function request(path: string, options: RequestInit = {}) {
  const base = getApiBaseUrl();
  if (!base) throw new Error("The import service is not configured.");
  const response = await fetch(`${base}${path}`, { ...options, credentials: "include", cache: "no-store", headers: { Accept: "application/json", ...options.headers } });
  if (!response.ok) throw new ImportSettingsApiError(await readApiErrorMessage(response, "Import settings could not be loaded. Please try again."), response.status);
  return response.json() as Promise<unknown>;
}
export async function getImportAvailability(signal?: AbortSignal) {
  return availabilitySchema.parse(await request("/imports/availability", { signal }));
}
export async function getAdminImportSettings(signal?: AbortSignal) {
  return adminSchema.parse(await request("/admin/import-settings", { signal })).settings;
}
export async function saveAdminImportSettings(settings: Pick<AdminImportSettings, "revision" | "enabled" | "providers" | "message">) {
  return adminSchema.parse(await request("/admin/import-settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) })).settings;
}
