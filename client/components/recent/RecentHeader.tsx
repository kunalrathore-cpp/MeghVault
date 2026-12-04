import { Cloud, FileSpreadsheet, Play, Scissors } from "lucide-react";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import styles from "./RecentHeader.module.css";

export function RecentHeader() {
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="recent-page-title">
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon="recent" aria-hidden="true">
            <ClayHeaderIcon kind="recent" />
          </span>
          <div className={styles.titleCopy}>
            <h1 id="recent-page-title">Recent</h1>
            <p>Track what&apos;s happening in your workspace.</p>
          </div>
        </div>
      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingFile} ${styles.pdfFile}`}>
          <Scissors />
        </div>
        <div className={`${styles.floatingFile} ${styles.sheetFile}`}>
          <FileSpreadsheet />
        </div>
        <div className={`${styles.floatingFile} ${styles.videoFile}`}>
          <Play />
        </div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.folderIllustration}>
          <div className={styles.folderTab} />
          <div className={styles.folderBody}>
            <Cloud className={styles.folderCloud} />
          </div>
        </div>
      </div>
    </section>
  );
}
