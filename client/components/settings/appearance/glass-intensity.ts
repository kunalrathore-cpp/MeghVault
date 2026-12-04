export const DEFAULT_GLASS_INTENSITY = 60;

// Shared with the theme bootstrap so persisted settings apply before React renders.
export const GLASS_INTENSITY_CHANNELS = {
  "--mv-glass-blur-size": [6, 38, "px"],
  "--mv-glass-saturation": [112, 175, "%"],
  "--mv-glass-surface-alpha": [0.97, 0.40, ""],
  "--mv-glass-surface-soft-alpha": [0.94, 0.28, ""],
  "--mv-glass-surface-raised-alpha": [0.99, 0.56, ""],
  "--mv-glass-surface-raised-soft-alpha": [0.96, 0.40, ""],
  "--mv-glass-dark-alpha": [0.9, 0.26, ""],
  "--mv-glass-dark-raised-alpha": [0.94, 0.43, ""],
  "--mv-glass-light-glint-alpha": [0.06, 0.62, ""],
  "--mv-glass-light-rim-alpha": [0.48, 0.96, ""],
  "--mv-glass-light-shadow-alpha": [0.045, 0.18, ""],
  "--mv-glass-dark-glint-alpha": [0.025, 0.22, ""],
  "--mv-glass-dark-rim-alpha": [0.12, 0.42, ""],
  "--mv-glass-dark-shadow-alpha": [0.22, 0.56, ""],
  "--mv-glass-accent-glow": [2, 16, "%"],
  "--mv-glass-sidebar-decor-opacity": [0.85, 0.3, ""],
} as const;

export function getGlassIntensityCssVariables(value: number): Record<string, string> {
  const intensity = Math.min(100, Math.max(0, value)) / 100;
  return Object.fromEntries(
    Object.entries(GLASS_INTENSITY_CHANNELS).map(([property, [low, high, unit]]) => [
      property,
      `${(low + (high - low) * intensity).toFixed(unit ? 1 : 3)}${unit}`,
    ]),
  );
}

export function applyGlassIntensity(root: HTMLElement, value: number): void {
  root.dataset.glassIntensity = String(value);
  for (const [property, cssValue] of Object.entries(getGlassIntensityCssVariables(value))) {
    root.style.setProperty(property, cssValue);
  }
}
