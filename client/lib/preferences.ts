import * as z from "zod/mini";
import { DEFAULT_ACCENT_COLOR } from "@/components/settings/appearance/accent-colors";
import { DEFAULT_CARD_RADIUS_STYLE } from "@/components/settings/appearance/card-radius";
import { DEFAULT_GLASS_INTENSITY } from "@/components/settings/appearance/glass-intensity";

export const preferencesSchema = z.strictObject({
  displayMode: z.enum(["light", "dark", "system"]),
  accentEnabled: z.boolean(),
  accentColor: z.enum(["ocean-blue", "vyo-onyx", "midnight-azure", "graphite-studio", "copper-slate", "ember-orange", "sunlit-yellow", "grove-green", "studio-rose", "signal-red", "barbie-pink", "aurora-teal", "brainwave-slate", "velvet-lilac", "champagne-noir", "electric-lime"]),
  sidebarAccentEnabled: z.boolean(),
  iconColorMode: z.enum(["original", "accent"]),
  cardRadiusStyle: z.enum(["slightly-rounded", "balanced", "more-rounded"]),
  glassIntensity: z.number().check(z.int(), z.minimum(0), z.maximum(100)),
});
export const preferencePatchSchema = z.partial(preferencesSchema);
export type UserPreferences = z.infer<typeof preferencesSchema>;
export type PreferencePatch = Partial<UserPreferences>;
export type PreferenceStatus = "loading" | "pending" | "saving" | "saved" | "retrying" | "error";
export const DEFAULT_PREFERENCES: UserPreferences = {
  displayMode: "light", accentEnabled: false, accentColor: DEFAULT_ACCENT_COLOR,
  sidebarAccentEnabled: true, iconColorMode: "original", cardRadiusStyle: DEFAULT_CARD_RADIUS_STYLE,
  glassIntensity: DEFAULT_GLASS_INTENSITY,
};
export const preferenceKeys = Object.keys(DEFAULT_PREFERENCES) as (keyof UserPreferences)[];
export function pickPreferences(value: UserPreferences): UserPreferences {
  return Object.fromEntries(preferenceKeys.map((key) => [key, value[key]])) as UserPreferences;
}
export function preferenceDiff(before: UserPreferences, after: UserPreferences): PreferencePatch {
  return Object.fromEntries(preferenceKeys.filter((key) => before[key] !== after[key]).map((key) => [key, after[key]]));
}
