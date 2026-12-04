
import { Square } from "lucide-react";
import type { CardRadiusStyle as CardRadiusStyleValue } from "./card-radius";
import { cardRadiusOptions } from "./card-radius";
import styles from "./CardRadiusStyle.module.css";

type CardRadiusStyleProps = {
  value: CardRadiusStyleValue;
  onChange: (style: CardRadiusStyleValue) => void;
};

export function CardRadiusStyle({ value, onChange }: CardRadiusStyleProps) {
  return (
    <section
      className={styles.card}
      data-radius-surface="card"
      aria-labelledby="card-radius-title"
    >
      <div className={styles.sectionHeader}>
        <span
          className={styles.sectionIcon}
          data-settings-neutral-icon=""
          aria-hidden="true"
        >
          <Square />
        </span>
        <div>
          <h2 id="card-radius-title">Card Radius Style</h2>
          <p>Choose the corner radius for cards and panels.</p>
        </div>
      </div>

      <div
        className={styles.options}
        aria-label="Card radius style"
        role="radiogroup"
      >
        {cardRadiusOptions.map((option) => {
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
              <span
                className={`${styles.preview} ${styles[option.id]}`}
                aria-hidden="true"
              >
                <span />
              </span>
              <span className={styles.optionMeta}>
                <span
                  className={`${styles.radio} ${isSelected ? styles.radioSelected : ""}`}
                />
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
