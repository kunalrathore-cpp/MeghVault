import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { ClayHeaderIcon, type ClayHeaderIconKind } from "./ClayHeaderIcon";
import styles from "./WorkspacePageHeader.module.css";

type WorkspacePageHeaderProps = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  clayIcon?: ClayHeaderIconKind;
  illustrationIcons?: readonly [LucideIcon, LucideIcon, LucideIcon];
  actions?: ReactNode;
};

/** Shared visual structure for workspace section headers. */
export function WorkspacePageHeader({ id, title, description, icon: Icon, clayIcon = "folder", illustrationIcons, actions }: WorkspacePageHeaderProps) {
  const [FirstIcon, SecondIcon, ThirdIcon] = illustrationIcons ?? [Icon, Icon, Icon];
  return (
    <section className={`${styles.hero} ${!illustrationIcons ? styles.withoutIllustration : ""}`} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby={id}>
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon={clayIcon} aria-hidden="true"><ClayHeaderIcon kind={clayIcon} /></span>
          <div className={styles.titleCopy}><h1 id={id}>{title}</h1><p>{description}</p></div>
        </div>
      </div>
      {actions ? <div className={styles.headerActions}>{actions}</div> : null}
      {illustrationIcons ? <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingAsset} ${styles.firstAsset}`}><FirstIcon /></div>
        <div className={`${styles.floatingAsset} ${styles.secondAsset}`}><SecondIcon /></div>
        <div className={`${styles.floatingAsset} ${styles.thirdAsset}`}><ThirdIcon /></div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" /><div className={styles.cloudBack} data-theme-decor="cloud" /><div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.folderIllustration}><div className={styles.folderTab} /><div className={styles.folderBody}><Icon className={styles.folderIcon} /></div></div>
      </div> : null}
    </section>
  );
}
