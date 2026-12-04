import { z } from "zod";

export const preferenceShape = {
  displayMode: z.enum(["light", "dark", "system"]),
  accentEnabled: z.boolean(),
  accentColor: z.enum(["ocean-blue", "vyo-onyx", "midnight-azure", "graphite-studio", "copper-slate", "ember-orange", "sunlit-yellow", "grove-green", "studio-rose", "signal-red", "barbie-pink", "aurora-teal", "brainwave-slate", "velvet-lilac", "champagne-noir", "electric-lime"]),
  sidebarAccentEnabled: z.boolean(),
  iconColorMode: z.enum(["original", "accent"]),
  cardRadiusStyle: z.enum(["slightly-rounded", "balanced", "more-rounded"]),
  glassIntensity: z.number().int().min(0).max(100),
};
export const preferencesSchema = z.object(preferenceShape).strict();
export const preferencesPatchSchema = preferencesSchema.partial().refine((value) => Object.keys(value).length > 0, "Choose at least one preference to update.");
export type UserPreferences = z.infer<typeof preferencesSchema>;
export const DEFAULT_PREFERENCES: UserPreferences = {
  displayMode: "light", accentEnabled: false, accentColor: "ocean-blue",
  sidebarAccentEnabled: true, iconColorMode: "original", cardRadiusStyle: "balanced", glassIntensity: 60,
};

export function normalizePreferences(value: unknown): UserPreferences {
  const stored = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return Object.fromEntries(Object.entries(preferenceShape).map(([key, schema]) => {
    const parsed = schema.safeParse(stored[key]);
    return [key, parsed.success ? parsed.data : DEFAULT_PREFERENCES[key as keyof UserPreferences]];
  })) as UserPreferences;
}
