

import { lazy, Suspense, useState } from "react";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { useSettingsStore } from "@/stores/settings.store";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import { logoutCurrentSession } from "@/lib/api/account-settings";
import { currentUserQueryKeys } from "@/lib/query-keys";
import { useToastStore } from "@/stores/toast.store";
import { AccentColor } from "../appearance/AccentColor";
import { CardRadiusStyle } from "../appearance/CardRadiusStyle";
import { DisplayMode } from "../appearance/DisplayMode";
import { GlassIntensity } from "../appearance/GlassIntensity";
import { SettingsHero } from "./SettingsHero";
import { SettingsActionDialog, type SettingsAction } from "./SettingsActionDialogs";
import { getSettingsTab } from "./settings-tabs";
import styles from "./SettingsPageContent.module.css";

const AccountPage = lazy(() => import("../account/AccountPage").then(m=>({default:m.AccountPage})));
const SubscriptionPage = lazy(() => import("../subscription/SubscriptionPage").then(m=>({default:m.SubscriptionPage})));
const PrivacySecurityPage = lazy(() => import("../privacy-security/PrivacySecurityPage").then(m=>({default:m.PrivacySecurityPage})));

function SettingsTabLoading({ label }: { label: string }) {
  return (
    <div className={styles.tabLoading} role="status" aria-busy="true">
      <span aria-hidden="true" />
      {label}
    </div>
  );
}

export function SettingsPageContent() {
  const profile = useCurrentUserProfile();
  const queryClient = useQueryClient();
  const flashToast = useToastStore((state) => state.flashToast);
  const showError = useToastStore((state) => state.showError);
  const [action, setAction] = useState<SettingsAction | null>(null);
  const logoutMutation = useMutation({ mutationFn: logoutCurrentSession });
  const activeTab = useSettingsStore((state) => state.activeTab);
  const hasHydrated = useSettingsStore((state) => state.hasHydrated);
  const preferencesReady = useSettingsStore((state) => state.preferencesReady);
  const preferencesOwnerId = useSettingsStore((state) => state.preferencesOwnerId);
  const setActiveTab = useSettingsStore((state) => state.setActiveTab);
  const displayMode = useSettingsStore((state) => state.displayMode);
  const setDisplayMode = useSettingsStore((state) => state.setDisplayMode);
  const cardRadius = useSettingsStore((state) => state.cardRadiusStyle);
  const setCardRadius = useSettingsStore((state) => state.setCardRadiusStyle);
  const glassIntensity = useSettingsStore((state) => state.glassIntensity);
  const setGlassIntensity = useSettingsStore((state) => state.setGlassIntensity);
  const accentColor = useSettingsStore((state) => state.accentColor);
  const selectAccentColor = useSettingsStore((state) => state.selectAccentColor);
  const accentEnabled = useSettingsStore((state) => state.accentEnabled);
  const setAccentEnabled = useSettingsStore((state) => state.setAccentEnabled);
  const sidebarAccentEnabled = useSettingsStore((state) => state.sidebarAccentEnabled);
  const setSidebarAccentEnabled = useSettingsStore((state) => state.setSidebarAccentEnabled);
  const iconColorMode = useSettingsStore((state) => state.iconColorMode);
  const setIconColorMode = useSettingsStore((state) => state.setIconColorMode);
  const activeTabDetails = getSettingsTab(activeTab);

  function handleSettingsAction(nextAction: SettingsAction) {
    if (nextAction.type !== "logout") {
      setAction(nextAction);
      return;
    }
    if (logoutMutation.isPending) return;
    logoutMutation.mutate(undefined, {
      onSuccess: async () => {
        flashToast({ title: "Signed out", message: "You have been logged out.", type: "success" });
        await queryClient.cancelQueries({ queryKey: currentUserQueryKeys.profile });
        queryClient.clear();
        window.location.replace("/auth");
      },
      onError: (cause) => showError({ title: "Could not log out", message: cause instanceof Error ? cause.message : "Please try again." }),
    });
  }

  if (!hasHydrated) {
    return (
      <section className={`${styles.page} ${styles.hydrating}`} aria-busy="true" aria-label="Settings">
        <div className={styles.hydrationPlaceholder} aria-hidden="true">
          <div className={styles.placeholderHero} />
          <div className={styles.placeholderContent} />
        </div>
      </section>
    );
  }

  return (
    <section className={`${styles.page} ${styles.ready}`} aria-label="Settings">
      <SettingsHero activeTab={activeTab} onTabChange={setActiveTab} />
      <div
        aria-labelledby={`settings-tab-${activeTab}`}
        className={styles.tabPanel}
        id="settings-tab-panel"
        role="tabpanel"
      >
        {activeTab === "appearance" ? (
          <fieldset className={styles.appearancePanel} disabled={!preferencesReady || preferencesOwnerId !== profile.data?.id} aria-label="Appearance preferences">
            <DisplayMode value={displayMode} onChange={setDisplayMode} />
            <AccentColor
              value={accentColor}
              enabled={accentEnabled}
              onToggle={() => setAccentEnabled(!accentEnabled)}
              sidebarAccentEnabled={sidebarAccentEnabled}
              onSidebarAccentToggle={() => setSidebarAccentEnabled(!sidebarAccentEnabled)}
              iconColorMode={iconColorMode}
              onIconColorModeChange={setIconColorMode}
              onChange={selectAccentColor}
            />
            <div className={styles.appearanceControls}>
              <CardRadiusStyle value={cardRadius} onChange={setCardRadius} />
              <GlassIntensity value={glassIntensity} onChange={setGlassIntensity} />
            </div>
          </fieldset>
        ) : activeTab === "privacy-security" ? (
          <Suspense fallback={<SettingsTabLoading label="Loading security settings"/>}><PrivacySecurityPage profile={profile.data} onAction={handleSettingsAction} onChangeEmail={() => setAction({ type: "change-email" })} /></Suspense>
        ) : activeTab === "account" ? (
          <Suspense fallback={<SettingsTabLoading label="Loading account settings"/>}><AccountPage key={`${profile.data?.id ?? "account"}:${profile.data?.name ?? ""}`} profile={profile.data} onAction={handleSettingsAction} /></Suspense>
        ) : activeTab === "subscription" ? (
          <Suspense fallback={<SettingsTabLoading label="Loading subscription"/>}><SubscriptionPage profile={profile.data} /></Suspense>
        ) : null}
        <span className={styles.screenReaderOnly}>{activeTabDetails.label} settings selected.</span>
      </div>
      {action && action.type !== "logout" ? <SettingsActionDialog
        key={action.type}
        action={action}
        profile={profile.data}
        onClose={() => setAction(null)}
        onStartTransfer={(email) => setAction({ type: "transfer", initialEmail: email })}
      /> : null}
    </section>
  );
}





