import { KeyRound, Settings2, ShieldCheck, UsersRound } from "lucide-react";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import styles from "./AdminHeader.module.css";

export function AdminHeader({ rbacEnabled }: { rbacEnabled: boolean | null }) {
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="admin-title">
      <div className={styles.heroContent}>
        <div className={styles.headingGroup}>
          <span className={styles.titleIcon} data-clay-header-icon="admin" aria-hidden="true"><ClayHeaderIcon kind="admin" /></span>
          <div className={styles.titleCopy}>
            <h1 id="admin-title">Admin Panel</h1>
            <p>Manage users, roles, access, storage limits and workspace security.</p>
          </div>
        </div>
      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingAsset} ${styles.usersAsset}`}><UsersRound /></div>
        <div className={`${styles.floatingAsset} ${styles.keyAsset}`}><KeyRound /></div>
        <div className={`${styles.floatingAsset} ${styles.settingsAsset}`}><Settings2 /></div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.folderIllustration}>
          <div className={styles.folderTab} />
          <div className={styles.folderBody}><ShieldCheck className={styles.folderShield} /></div>
        </div>
      </div>

      <span className={`${styles.rbacBadge} ${rbacEnabled ? styles.rbacEnabled : styles.rbacDisabled}`}>
        <ShieldCheck aria-hidden="true" /> {rbacEnabled === null ? "Checking admin access" : `RBAC ${rbacEnabled ? "enabled" : "unavailable"}`}
      </span>
    </section>
  );
}
