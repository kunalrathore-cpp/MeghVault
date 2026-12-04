import { z } from "zod";

export const importProviderSchema = z.enum(["google-drive", "google-photos", "github"]);
export const importProvidersSchema = z.object({
  "google-drive": z.boolean(), "google-photos": z.boolean(), github: z.boolean(),
}).strict();
export const importSettingsPatchSchema = z.object({
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER - 1),
  enabled: z.boolean().optional(), providers: importProvidersSchema.partial().optional(),
  message: z.string().trim().max(200).optional(),
}).strict().refine((value) => value.enabled !== undefined || value.message !== undefined || Object.keys(value.providers ?? {}).length > 0, "Choose at least one import setting to update.");
export type ImportProvider = z.infer<typeof importProviderSchema>;
