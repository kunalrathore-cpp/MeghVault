export type DisplayMode = "light" | "dark" | "system";
export type ResolvedDisplayMode = "light" | "dark";

export function resolveDisplayMode(mode: DisplayMode, systemPrefersDark: boolean): ResolvedDisplayMode {
  if (mode === "system") return systemPrefersDark ? "dark" : "light";
  return mode;
}

export type DisplayModeOption = {
  id: DisplayMode;
  label: string;
  description: string;
};

export const displayModeOptions: readonly DisplayModeOption[] = [
  { id: "light", label: "Light", description: "A clean and bright experience" },
  { id: "dark", label: "Dark", description: "Easy on the eyes" },
  { id: "system", label: "System", description: "Follow your device settings" },
];
