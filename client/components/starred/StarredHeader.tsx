
import { Code2, FileImage, Play, Star } from "lucide-react";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import styles from "./StarredHeader.module.css";

export function StarredHeader() {
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="starred-page-title">
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon="starred" aria-hidden="true">
            <ClayHeaderIcon kind="starred" />
          </span>
          <div className={styles.titleCopy}>
            <h1 id="starred-page-title">Starred</h1>
            <p>Your important files, always within reach.</p>
          </div>
        </div>

      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingAsset} ${styles.codeAsset}`}><Code2 /></div>
        <div className={`${styles.floatingAsset} ${styles.imageAsset}`}><FileImage /></div>
        <div className={`${styles.floatingAsset} ${styles.videoAsset}`}><Play /></div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.folderIllustration}>
          <div className={styles.folderTab} />
          <div className={styles.folderBody}>
            <Star className={styles.folderStar} />
          </div>
        </div>
      </div>
    </section>
  );
}
