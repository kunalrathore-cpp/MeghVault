import type { CSSProperties } from "react";
import { ArrowUp } from "lucide-react";
import styles from "./HomeStatsGrid.module.css";
import type { HomeStatItem, HomeStatTone } from "./home-stats.data";

type HomeStatsGridProps = { stats: readonly HomeStatItem[] };

const toneClasses: Record<HomeStatTone, string> = {
  blue: styles.blueTone,
  cyan: styles.cyanTone,
  violet: styles.violetTone,
  pink: styles.pinkTone,
  orange: styles.orangeTone,
};

export function HomeStatsGrid({ stats }: HomeStatsGridProps) {
  return (
    <section className={styles.grid} aria-label="Workspace statistics" aria-live="polite">
      {stats.map((stat) => {
        const Icon = stat.icon;
        const iconToneClass = toneClasses[stat.tone];
        const visualToneClass = toneClasses[stat.visualTone ?? stat.tone];

        return (
          <article className={styles.card} data-radius-surface="card" key={stat.id}>
            {stat.visual.type === "ring" ? (
              <div
                className={`${styles.ringVisual} ${visualToneClass}`}
                style={{ "--progress": `${stat.visual.percentage}%` } as CSSProperties}
                aria-label={`${stat.visual.percentage}% used`}
                role="img"
              ><span /></div>
            ) : (
              <div className={`${styles.iconTile} ${iconToneClass}`} aria-hidden="true"><Icon /></div>
            )}

            <div className={styles.cardContent}>
              <p className={styles.label}>{stat.label}</p>
              <p className={styles.value}>{stat.value}</p>
              {stat.trend ? (
                <p className={styles.helperText}><ArrowUp className={styles.trend} aria-hidden="true" />{stat.trend.value} {stat.trend.label}</p>
              ) : <p className={styles.helperText}>{stat.helperText}</p>}
            </div>

            {stat.visual.type === "bars" ? (
              <div className={`${styles.barsVisual} ${visualToneClass}`} aria-hidden="true">
                {stat.visual.heights.map((height, index) => <span key={`${stat.id}-bar-${index}`} style={{ height: `${height}%` }} />)}
              </div>
            ) : null}
          </article>
        );
      })}
    </section>
  );
}
