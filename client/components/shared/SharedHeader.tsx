import { FileImage, FileText, FolderOpen, Share2 } from "lucide-react";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import styles from "./SharedHeader.module.css";

export function SharedHeader() {
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="shared-page-title">
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon="share" aria-hidden="true">
            <ClayHeaderIcon kind="share" />
          </span>
          <div className={styles.titleCopy}>
            <h1 id="shared-page-title">Shared</h1>
            <p>Manage your files, people and permissions in one place.</p>
          </div>
        </div>
      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingAsset} ${styles.documentAsset}`}>
          <FileText />
        </div>
        <div className={`${styles.floatingAsset} ${styles.imageAsset}`}>
          <FileImage />
        </div>
        <div className={`${styles.floatingAsset} ${styles.folderAsset}`}>
          <FolderOpen />
        </div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.shareFolderIllustration}>
          <div className={styles.folderTab} />
          <div className={styles.folderBody}>
            <Share2 className={styles.shareMark} />
          </div>
        </div>
      </div>
    </section>
  );
}
