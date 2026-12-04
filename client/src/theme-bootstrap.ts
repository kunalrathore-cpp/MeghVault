import {
  accentColorValues,
  DEFAULT_ACCENT_COLOR,
} from "@/components/settings/appearance/accent-colors";
import {
  CARD_RADIUS_STYLES,
  DEFAULT_CARD_RADIUS_STYLE,
} from "@/components/settings/appearance/card-radius";
import {
  DEFAULT_GLASS_INTENSITY,
  GLASS_INTENSITY_CHANNELS,
} from "@/components/settings/appearance/glass-intensity";

export function initializeTheme() {
  const accents = accentColorValues;
  const cardRadiusStyles = CARD_RADIUS_STYLES;
  const glassChannels = GLASS_INTENSITY_CHANNELS;
  let saved: Record<string, unknown> = {};
  let sidebarCollapsed = false;
  let sidebarWidth = 300;
  try {
    sidebarCollapsed =
      localStorage.getItem("meghvault-sidebar-collapsed") === "true";
    const storedSidebarWidth = Number(
      localStorage.getItem("meghvault-sidebar-width"),
    );
    if (Number.isFinite(storedSidebarWidth) && storedSidebarWidth > 0)
      sidebarWidth = storedSidebarWidth;
    saved =
      JSON.parse(localStorage.getItem("meghvault-settings") || "null")?.state ||
      {};
  } catch {
    /* Storage may be unavailable. */
  }

  const dark =
    saved.displayMode === "dark" ||
    (saved.displayMode === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const accent = Object.prototype.hasOwnProperty.call(
    accents,
    String(saved.accentColor),
  )
    ? String(saved.accentColor)
    : DEFAULT_ACCENT_COLOR;
  const intensity =
    typeof saved.glassIntensity === "number" &&
    Number.isInteger(saved.glassIntensity) &&
    saved.glassIntensity >= 0 &&
    saved.glassIntensity <= 100
      ? saved.glassIntensity
      : DEFAULT_GLASS_INTENSITY;
  const normalizedIntensity = intensity / 100;
  const root = document.documentElement;
  const maxSidebarWidth = Math.min(
    300,
    Math.max(260, Math.floor(window.innerWidth * 0.2)),
  );
  sidebarWidth = Math.min(Math.max(sidebarWidth, 240), maxSidebarWidth);
  root.style.setProperty(
    "--mv-palette-color",
    accents[accent as keyof typeof accents],
  );
  root.style.setProperty("--mv-sidebar-width", sidebarWidth + "px");
  root.dataset.theme = dark ? "dark" : "light";
  root.dataset.sidebarCollapsed = String(sidebarCollapsed);
  root.dataset.sidebarWidth = String(sidebarWidth);
  root.dataset.cardRadius = cardRadiusStyles.includes(
    saved.cardRadiusStyle as (typeof cardRadiusStyles)[number],
  )
    ? String(saved.cardRadiusStyle)
    : DEFAULT_CARD_RADIUS_STYLE;
  root.dataset.accent = accent;
  root.dataset.accentEnabled = saved.accentEnabled === true ? "true" : "false";
  root.dataset.sidebarAccentEnabled =
    saved.accentEnabled !== true || saved.sidebarAccentEnabled === false
      ? "false"
      : "true";
  const hasLegacyAccentIconMode =
    saved.folderIconColorMode === "accent" ||
    saved.pageHeaderIconColorMode === "accent";
  const iconColorMode =
    saved.iconColorMode === "accent" ||
    (saved.iconColorMode !== "original" && hasLegacyAccentIconMode)
      ? "accent"
      : "original";
  root.dataset.folderIconColorMode = iconColorMode;
  root.dataset.headerIconColorMode = iconColorMode;
  root.dataset.glassIntensity = String(intensity);
  for (const [property, [low, high, unit]] of Object.entries(glassChannels)) {
    root.style.setProperty(
      property,
      (low + (high - low) * normalizedIntensity).toFixed(unit ? 1 : 3) + unit,
    );
  }
  root.style.colorScheme = dark ? "dark" : "light";
}
