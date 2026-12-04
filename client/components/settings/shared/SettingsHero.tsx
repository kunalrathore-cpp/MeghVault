
import {
  Check,
  AlertCircle,
  LoaderCircle,
  Palette,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { SettingsTabId } from "./settings-tabs";
import { ClayHeaderIcon } from "@/components/main-layout/ClayHeaderIcon";
import { settingsTabs } from "./settings-tabs";
import styles from "./SettingsHero.module.css";
import { useSettingsStore } from "@/stores/settings.store";

type SettingsHeroProps = {
  activeTab: SettingsTabId;
  onTabChange: (tabId: SettingsTabId) => void;
};

export function SettingsHero({ activeTab, onTabChange }: SettingsHeroProps) {
  const status = useSettingsStore((state) => state.preferencesStatus);
  const error = useSettingsStore((state) => state.preferencesError);
  const retry = useSettingsStore((state) => state.retryPreferences);
  const label = status === "saved" ? "Saved automatically" : status === "loading" ? "Loading preferences…" : status === "saving" ? "Saving preferences…" : status === "pending" ? "Unsaved changes…" : status === "retrying" ? "Waiting to retry save…" : "Preferences not synced";
  return (
    <section className={styles.hero} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="settings-title">
      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />

        <div className={`${styles.floatingTile} ${styles.paletteTile}`}>
          <Palette />
        </div>
        <div className={`${styles.floatingTile} ${styles.controlsTile}`}>
          <SlidersHorizontal />
        </div>
        <div className={`${styles.floatingTile} ${styles.securityTile}`}>
          <ShieldCheck />
        </div>

        <div className={styles.settingsFolder}>
          <div className={styles.folderTab} />
          <div className={styles.folderBody}>
            <Settings />
          </div>
        </div>
      </div>

      <div className={styles.headingRow}>
        <div className={styles.titleBlock}>
          <span className={styles.titleIcon} data-clay-header-icon="settings" aria-hidden="true">
            <ClayHeaderIcon kind="settings" />
          </span>
          <div>
            <h1 id="settings-title">Settings</h1>
            <p>Customize your MeghVault experience and manage your preferences.</p>
          </div>
        </div>

        <span className={styles.autoSave} role="status" aria-live="polite" data-status={status} title={error || label}>
          <span className={styles.autoSaveIcon} aria-hidden="true">
            {status === "saved" ? <Check /> : status === "error" ? <AlertCircle /> : <LoaderCircle />}
          </span>
          {label}
          {status === "error" ? <button type="button" onClick={retry}>Retry</button> : null}
        </span>
      </div>

      {status === "error" || status === "retrying" ? <div className={styles.syncError} role="alert">
        {error || "Your changes are kept on this device until they can be saved."}
        {status === "error" ? <button type="button" onClick={retry}>Retry sync</button> : null}
      </div> : null}

      <div className={styles.tabs} aria-label="Settings sections" role="tablist">
        {settingsTabs.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;

          return (
            <button
              aria-controls="settings-tab-panel"
              aria-selected={isActive}
              className={`${styles.tab} ${isActive ? styles.activeTab : ""}`}
              id={`settings-tab-${id}`}
              key={id}
              onClick={() => onTabChange(id)}
              onKeyDown={(event) => {
                const index = settingsTabs.findIndex((tab) => tab.id === activeTab);
                const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? settingsTabs.length - 1 : event.key === "ArrowRight" ? (index + 1) % settingsTabs.length : event.key === "ArrowLeft" ? (index + settingsTabs.length - 1) % settingsTabs.length : null;
                if (nextIndex === null) return;
                event.preventDefault();
                onTabChange(settingsTabs[nextIndex].id);
                event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex]?.focus();
              }}
              role="tab"
              tabIndex={isActive ? 0 : -1}
              type="button"
            >
              <Icon aria-hidden="true" data-settings-neutral-glyph="" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
