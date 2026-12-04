
import { useEffect, useState } from "react";
import { Palette } from "lucide-react";
import { MOBILE_NAVIGATION_MEDIA_QUERY } from "@/components/main-layout/mobile-navigation-breakpoint";
import type { AccentColorId } from "./accent-colors";
import { accentColorOptions } from "./accent-colors";
import type { IconColorMode } from "@/stores/settings.store";
import styles from "./AccentColor.module.css";

type AccentColorProps = {
  value: AccentColorId;
  enabled: boolean;
  sidebarAccentEnabled: boolean;
  onChange: (accentColor: AccentColorId) => void;
  onToggle: () => void;
  onSidebarAccentToggle: () => void;
  iconColorMode: IconColorMode;
  onIconColorModeChange: (mode: IconColorMode) => void;
};

export function AccentColor({ value, enabled, sidebarAccentEnabled, onChange, onToggle, onSidebarAccentToggle, iconColorMode, onIconColorModeChange }: AccentColorProps) {
  const useSidebarAccent = enabled && sidebarAccentEnabled;
  const [isBottomBarLayout, setIsBottomBarLayout] = useState(false);
  const navigationSurface = isBottomBarLayout ? "bottom bar" : "sidebar";

  useEffect(() => {
    const media = window.matchMedia(MOBILE_NAVIGATION_MEDIA_QUERY);
    const updateLayout = () => setIsBottomBarLayout(media.matches);
    updateLayout();
    media.addEventListener("change", updateLayout);
    return () => media.removeEventListener("change", updateLayout);
  }, []);

  return (
    <section className={styles.card} data-radius-surface="card" aria-labelledby="accent-color-title">
      <div className={styles.sectionHeader}>
        <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true">
          <Palette />
        </span>
        <div className={styles.headingCopy}>
          <h2 id="accent-color-title">Color Accents</h2>
          <p>{enabled ? "Choose the accent color used across MeghVault." : "Classic appearance is on. Select a swatch to restore color accents."}</p>
        </div>
        <button
          aria-checked={enabled}
          aria-label="Use color accents"
          className={`${styles.toggle} ${enabled ? styles.toggleOn : ""}`}
          onClick={onToggle}
          role="switch"
          type="button"
        >
          <span className={styles.toggleText}>{enabled ? "On" : "Off"}</span>
          <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
        </button>
      </div>

      <div className={`${styles.palette} ${!enabled ? styles.paletteInactive : ""}`} aria-label="Accent colors" role="radiogroup">
        {accentColorOptions.map((option) => {
          const isSelected = option.id === value;

          return (
            <button
              aria-checked={isSelected}
              aria-label={`${option.name.join(" ")} accent color`}
              className={`${styles.colorOption} ${isSelected ? styles.selected : ""}`}
              key={option.id}
              onClick={() => onChange(option.id)}
              role="radio"
              style={{ "--accent-color": option.value } as React.CSSProperties}
              type="button"
            >
              <span className={styles.swatch} aria-hidden="true" />
              <span className={styles.colorName}>{option.name.join(" ")}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.optionHeading}>
        <span>Apply accent to</span>
        <span>Choose where this color appears</span>
      </div>
      <div className={styles.applyOptions}>
        <div className={styles.sidebarOption}>
          <div className={styles.sidebarOptionCopy}>
            <strong>{isBottomBarLayout ? "Bottom bar color" : "Sidebar color"}</strong>
            <span>{!enabled ? `Turn on Color Accents to apply an accent to the ${navigationSurface}.` : sidebarAccentEnabled ? `Use the selected accent in the ${navigationSurface}.` : `Use the classic theme colors in the ${navigationSurface}.`}</span>
          </div>
          <button
            aria-checked={useSidebarAccent}
            aria-label={`Use accent color in ${navigationSurface}`}
            className={`${styles.toggle} ${useSidebarAccent ? styles.toggleOn : ""}`}
            disabled={!enabled}
            onClick={onSidebarAccentToggle}
            role="switch"
            type="button"
          >
            <span className={styles.toggleText}>{useSidebarAccent ? "On" : "Off"}</span>
            <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
          </button>
        </div>

        <div className={styles.sidebarOption}>
          <div className={styles.sidebarOptionCopy}>
            <strong>Folder and header icon colors</strong>
            <span>{!enabled ? "Turn on Color Accents to match both to the selected accent." : iconColorMode === "accent" ? "Use the selected accent for folders and page headers." : "Keep folder and page header icon colors unchanged."}</span>
          </div>
          <button
            aria-checked={enabled && iconColorMode === "accent"}
            aria-label="Use accent color for folder and page header icons"
            className={`${styles.toggle} ${enabled && iconColorMode === "accent" ? styles.toggleOn : ""}`}
            disabled={!enabled}
            onClick={() => onIconColorModeChange(iconColorMode === "accent" ? "original" : "accent")}
            role="switch"
            type="button"
          >
            <span className={styles.toggleText}>{enabled && iconColorMode === "accent" ? "On" : "Off"}</span>
            <span className={styles.toggleTrack} aria-hidden="true"><span /></span>
          </button>
        </div>
      </div>
    </section>
  );
}
