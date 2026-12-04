
import { Sparkles } from "lucide-react";
import styles from "./GlassIntensity.module.css";

type GlassIntensityProps = {
  value: number;
  onChange: (value: number) => void;
};

export function GlassIntensity({ value, onChange }: GlassIntensityProps) {
  return (
    <section className={styles.card} data-radius-surface="card" aria-labelledby="glass-intensity-title">
      <div className={styles.sectionHeader}>
        <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true">
          <Sparkles />
        </span>
        <div>
          <h2 id="glass-intensity-title">Glass Intensity</h2>
          <p>Adjust transparency, blur, and reflected light across the interface.</p>
        </div>
      </div>

      <div className={styles.control}>
        <div className={styles.valueRow}>
          <output htmlFor="glass-intensity" aria-live="polite">
            {value}%
          </output>
        </div>
        <input
          aria-label="Glass intensity"
          className={styles.range}
          id="glass-intensity"
          max="100"
          min="0"
          onChange={(event) => onChange(Number(event.target.value))}
          style={{ "--intensity": `${value}%` } as React.CSSProperties}
          type="range"
          value={value}
        />
        <div className={styles.scale} aria-hidden="true">
          <span>Subtle</span>
          <span>Default</span>
          <span>Intense</span>
        </div>
      </div>

      <div className={styles.preview} aria-hidden="true">
        <span className={styles.previewGlow} />
        <span className={styles.previewStripe} />
        <div className={styles.previewPane}>
          <span className={styles.previewSymbol}><Sparkles /></span>
          <span className={styles.previewCopy}>
            <strong>Live glass preview</strong>
            <small>Watch the color and light pass through</small>
          </span>
        </div>
      </div>
    </section>
  );
}
