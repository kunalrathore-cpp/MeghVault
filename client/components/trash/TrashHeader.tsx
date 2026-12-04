import { RotateCcw, FileImage, FileSpreadsheet, Trash2, Video } from "lucide-react";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import styles from "./TrashHeader.module.css";

export function TrashHeader() {
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="trash-page-title">
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon="trash" aria-hidden="true"><ClayHeaderIcon kind="trash" /></span>
          <div className={styles.titleCopy}>
            <h1 id="trash-page-title">Trash</h1>
            <p>Restore deleted files or permanently remove them.</p>
          </div>
        </div>
        <div className={styles.retentionNotice}>
          <RotateCcw aria-hidden="true" />
          <span>Restore or delete forever</span>
        </div>
      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingAsset} ${styles.imageAsset}`}><FileImage /></div>
        <div className={`${styles.floatingAsset} ${styles.sheetAsset}`}><FileSpreadsheet /></div>
        <div className={`${styles.floatingAsset} ${styles.videoAsset}`}><Video /></div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.binIllustration}>
          <div className={styles.binLid} />
          <div className={styles.binBody}><Trash2 /></div>
        </div>
      </div>
    </section>
  );
}
