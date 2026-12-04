
import { Sun } from "lucide-react";
import type { DisplayMode } from "./display-mode";
import { displayModeOptions } from "./display-mode";
import styles from "./DisplayMode.module.css";

type DisplayModeProps = {
  value: DisplayMode;
  onChange: (mode: DisplayMode) => void;
};

function Preview({ mode }: { mode: DisplayMode }) {
  return (
    <div className={`${styles.preview} ${styles[`${mode}Preview`]}`} aria-hidden="true">
      <div className={styles.previewSidebar}>
        <span className={styles.previewDot} />
        <span className={styles.previewLineShort} />
        <span className={styles.previewLine} />
        <span className={styles.previewLine} />
      </div>
      <div className={styles.previewMain}>
        <span className={styles.previewToolbar} />
        <span className={styles.previewImage} />
        <span className={styles.previewLine} />
        <span className={styles.previewLineShort} />
      </div>
    </div>
  );
}

export function DisplayMode({ value, onChange }: DisplayModeProps) {
  return (
    <section className={styles.card} data-radius-surface="card" aria-labelledby="display-mode-title">
      <div className={styles.sectionHeader}>
        <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true">
          <Sun />
        </span>
        <div>
          <h2 id="display-mode-title">Display Mode</h2>
          <p>Choose how MeghVault looks on your device.</p>
        </div>
      </div>

      <div className={styles.options} aria-label="Display mode" role="radiogroup">
        {displayModeOptions.map((option) => {
          const isSelected = option.id === value;

          return (
            <button
              aria-checked={isSelected}
              className={`${styles.option} ${isSelected ? styles.selected : ""}`}
              data-radius-surface="nested-card"
              key={option.id}
              onClick={() => onChange(option.id)}
              role="radio"
              type="button"
            >
              <Preview mode={option.id} />
              <span className={styles.optionMeta}>
                <span className={`${styles.radio} ${isSelected ? styles.radioSelected : ""}`} />
                <span className={styles.optionCopy}>
                  <strong>{option.label}</strong>
                  <small>{option.description}</small>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
