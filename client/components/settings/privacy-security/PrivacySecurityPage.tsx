
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarDays,
  Check,
  Clock3,
  KeyRound,
  Laptop,
  Mail,
  Monitor,
  Network,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Tablet,
} from "lucide-react";
import { Icon } from "@iconify/react";
import googleIcon from "@iconify-icons/logos/google-icon";
import { GithubIcon } from "@/components/ui/Icons";
import type { CurrentUserProfile } from "@/lib/api/user-profile";
import { getUserSessions, type UserSession } from "@/lib/api/sessions";
import { currentUserQueryKeys } from "@/lib/query-keys";
import type { SettingsAction } from "../shared/SettingsActionDialogs";
import styles from "./PrivacySecurityPage.module.css";

type PrivacySecurityPageProps = {
  profile: CurrentUserProfile | undefined;
  onAction: (action: SettingsAction) => void;
  onChangeEmail: () => void;
};

function sessionDeviceLabel(session: UserSession) {
  if (session.deviceType === "unknown") return "Unknown device";
  if (session.osName === "Unknown operating system") return `${session.deviceType[0].toUpperCase()}${session.deviceType.slice(1)} device`;
  return `${session.osName} ${session.deviceType}`;
}

function sessionBrowserLabel(session: UserSession) {
  return session.browserVersion ? `${session.browserName} ${session.browserVersion}` : session.browserName;
}

function sessionAuthLabel(method: UserSession["authMethod"]) {
  if (method === "email") return "Email verification code";
  if (method === "google") return "Google sign-in";
  if (method === "github") return "GitHub sign-in";
  return "Sign-in method unavailable";
}

function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function SessionDeviceIcon({ deviceType }: { deviceType: UserSession["deviceType"] }) {
  const DeviceIcon = deviceType === "mobile" ? Smartphone : deviceType === "tablet" ? Tablet : deviceType === "desktop" ? Laptop : Monitor;
  return <DeviceIcon aria-hidden="true" />;
}

function ActiveSessions({ profile, onAction }: Pick<PrivacySecurityPageProps, "profile" | "onAction">) {
  const userId = profile?.id;
  const query = useQuery({
    queryKey: currentUserQueryKeys.sessions(userId || "signed-out"),
    queryFn: ({ signal }) => getUserSessions(signal),
    enabled: Boolean(userId),
    staleTime: 15_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: false,
  });
  const sessions = query.data?.sessions ?? [];
  const otherSessions = sessions.filter((session) => !session.isCurrent);

  return (
    <section className={styles.securityCard} data-radius-surface="card" aria-labelledby="active-sessions-title">
      <header className={styles.sectionHeader}>
        <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true"><ShieldCheck /></span>
        <div className={styles.sectionTitle}>
          <h2 id="active-sessions-title">Active sessions</h2>
          <p>Review signed-in devices and end access you don’t recognize.</p>
        </div>
        {query.isSuccess ? <span className={styles.sessionCount}>{sessions.length} active {sessions.length === 1 ? "session" : "sessions"}</span> : null}
      </header>

      {query.isSuccess && otherSessions.length > 0 ? (
        <div className={styles.sessionToolbar}>
          <p>Signing out a device takes effect the next time it connects.</p>
          <button className={styles.dangerAction} type="button" onClick={() => onAction({ type: "logout-others" })}>
            <ShieldCheck aria-hidden="true" />
            <span>Sign out other devices</span>
          </button>
        </div>
      ) : null}

      {query.isPending ? (
        <div className={styles.sessionState} role="status" aria-busy="true"><span className={styles.loadingDot} aria-hidden="true" />Loading active sessions…</div>
      ) : query.isError ? (
        <div className={styles.sessionError} role="alert">
          <AlertCircle aria-hidden="true" />
          <p>We couldn’t load your active sessions. Your account is still protected.</p>
          <button className={styles.retryButton} type="button" onClick={() => void query.refetch()}><RotateCw aria-hidden="true" />Try again</button>
        </div>
      ) : sessions.length === 0 ? (
        <div className={styles.sessionState}>No active sessions were found for this account.</div>
      ) : (
        <ul className={styles.sessionList} aria-label="Signed-in devices">
          {sessions.map((session) => {
            const label = sessionDeviceLabel(session);
            return (
              <li className={styles.sessionItem} data-current={session.isCurrent || undefined} key={session.id}>
                <div className={styles.sessionMain}>
                  <span className={styles.deviceIcon}><SessionDeviceIcon deviceType={session.deviceType} /></span>
                  <div className={styles.sessionHeading}>
                    <div className={styles.deviceTitle}>
                      <h3>{label}</h3>
                      {session.isCurrent ? <span className={styles.currentBadge}><Check aria-hidden="true" />This device</span> : null}
                    </div>
                    <p>{sessionBrowserLabel(session)}</p>
                  </div>
                  {session.isCurrent ? (
                    <button className={styles.actionButton} type="button" onClick={() => onAction({ type: "logout" })}>Sign out</button>
                  ) : (
                    <button
                      className={styles.revokeButton}
                      type="button"
                      aria-label={`Sign out ${label}`}
                      onClick={() => onAction({ type: "revoke-session", sessionId: session.id, deviceLabel: label })}
                    >
                      Sign out
                    </button>
                  )}
                </div>
                <dl className={styles.sessionDetails}>
                  <div><dt><Clock3 aria-hidden="true" />Last active</dt><dd><time dateTime={session.lastActiveAt}>{session.isCurrent ? "Active now" : formatSessionDate(session.lastActiveAt)}</time></dd></div>
                  <div><dt><CalendarDays aria-hidden="true" />Signed in</dt><dd><time dateTime={session.createdAt}>{formatSessionDate(session.createdAt)}</time></dd></div>
                  <div><dt><KeyRound aria-hidden="true" />Sign-in method</dt><dd>{sessionAuthLabel(session.authMethod)}</dd></div>
                  <div><dt><Network aria-hidden="true" />Masked IP</dt><dd>{session.maskedIpAddress}</dd></div>
                  <div><dt><Clock3 aria-hidden="true" />Expires</dt><dd><time dateTime={session.expiresAt}>{formatSessionDate(session.expiresAt)}</time></dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}

      <p className={styles.privacyNote}>Browser and operating system are estimated from request headers. IP addresses are masked before they are stored.</p>
    </section>
  );
}

export function PrivacySecurityPage({ profile, onAction, onChangeEmail }: PrivacySecurityPageProps) {
  return (
    <div className={styles.page} aria-label="Privacy and Security settings">
      <ActiveSessions profile={profile} onAction={onAction} />

      <section className={styles.securityCard} data-radius-surface="card" aria-labelledby="auth-methods-title">
        <header className={styles.sectionHeader}>
          <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true"><KeyRound /></span>
          <div className={styles.sectionTitle}>
            <h2 id="auth-methods-title">Authentication methods</h2>
            <p>Review the sign-in methods connected to your MeghVault account.</p>
          </div>
        </header>

        <div className={styles.methodList} data-radius-surface="nested-card">
          <div className={styles.methodRow}>
            <span className={`${styles.methodIcon} ${styles.emailMethod}`} data-settings-neutral-icon="" aria-hidden="true"><Mail /></span>
            <div className={styles.methodCopy}>
              <strong>Email verification code</strong>
              <p>Primary passwordless sign-in · {profile?.email || "Email unavailable"}</p>
            </div>
            <div className={styles.methodActions}>
              <button className={styles.actionButton} type="button" onClick={onChangeEmail}>Change email</button>
              <span className={styles.connectedBadge}><Check aria-hidden="true" />{profile?.authProvider?.emailAuth ? "Primary & verified" : "Primary email"}</span>
            </div>
          </div>

          <div className={styles.methodRow}>
            <span className={`${styles.methodIcon} ${styles.googleMethod}`} aria-hidden="true"><Icon icon={googleIcon} /></span>
            <div className={styles.methodCopy}><strong>Google account</strong><p>Google OAuth sign-in for this account.</p></div>
            <span className={`${styles.connectedBadge} ${!profile?.authProvider?.googleAuth ? styles.notConnected : ""}`}>
              {profile?.authProvider?.googleAuth ? <Check aria-hidden="true" /> : null}{profile?.authProvider?.googleAuth ? "Connected" : "Not connected"}
            </span>
          </div>

          <div className={styles.methodRow}>
            <span className={`${styles.methodIcon} ${styles.githubMethod}`} aria-hidden="true"><GithubIcon /></span>
            <div className={styles.methodCopy}><strong>GitHub account</strong><p>GitHub OAuth sign-in for this account.</p></div>
            <span className={`${styles.connectedBadge} ${!profile?.authProvider?.githubAuth ? styles.notConnected : ""}`}>
              {profile?.authProvider?.githubAuth ? <Check aria-hidden="true" /> : null}{profile?.authProvider?.githubAuth ? "Connected" : "Not connected"}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
