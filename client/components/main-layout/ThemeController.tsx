
import { useEffect } from "react";
import { useSettingsStore } from "@/stores/settings.store";
import { resolveDisplayMode } from "@/components/settings/appearance/display-mode";
import { accentColorValues } from "@/components/settings/appearance/accent-colors";
import { applyGlassIntensity } from "@/components/settings/appearance/glass-intensity";

export function ThemeController() {
  const hasHydrated = useSettingsStore((state) => state.hasHydrated);
  const displayMode = useSettingsStore((state) => state.displayMode);
  const cardRadiusStyle = useSettingsStore((state) => state.cardRadiusStyle);
  const glassIntensity = useSettingsStore((state) => state.glassIntensity);
  const accentColor = useSettingsStore((state) => state.accentColor);
  const accentEnabled = useSettingsStore((state) => state.accentEnabled);
  const sidebarAccentEnabled = useSettingsStore((state) => state.sidebarAccentEnabled);
  const iconColorMode = useSettingsStore((state) => state.iconColorMode);

  useEffect(() => {
    if (!hasHydrated) return;

    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const resolvedMode = resolveDisplayMode(displayMode, systemTheme.matches);
      document.documentElement.dataset.theme = resolvedMode;
      document.documentElement.dataset.cardRadius = cardRadiusStyle;
      applyGlassIntensity(document.documentElement, glassIntensity);
      document.documentElement.dataset.accent = accentColor;
      document.documentElement.dataset.accentEnabled = String(accentEnabled);
      document.documentElement.dataset.sidebarAccentEnabled = String(accentEnabled && sidebarAccentEnabled);
      document.documentElement.dataset.folderIconColorMode = iconColorMode;
      document.documentElement.dataset.headerIconColorMode = iconColorMode;
      document.documentElement.style.setProperty("--mv-palette-color", accentColorValues[accentColor]);
      document.documentElement.style.colorScheme = resolvedMode;
    };

    applyTheme();
    if (displayMode !== "system") return;

    systemTheme.addEventListener("change", applyTheme);
    return () => systemTheme.removeEventListener("change", applyTheme);
  }, [accentColor, accentEnabled, cardRadiusStyle, displayMode, glassIntensity, hasHydrated, iconColorMode, sidebarAccentEnabled]);

  return null;
}
