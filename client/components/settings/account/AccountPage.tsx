
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { StorageMeter } from "@/components/account-storage/StorageMeter";
import { ImportAllowanceMeter } from "@/components/account-storage/ImportAllowanceMeter";
import { formatFileSize } from "@/components/files/file-format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, Database, Info, LoaderCircle, RefreshCw, Save, Trash2, Upload, UserRound } from "lucide-react";
import { updateAccountProfile } from "@/lib/api/account-settings";
import { resolveProfileImageSrc } from "@/lib/api/user-profile";
import { currentUserQueryKeys } from "@/lib/query-keys";
import { useToastStore } from "@/stores/toast.store";
import type { CurrentUserProfile } from "@/lib/api/user-profile";
import type { SettingsAction } from "../shared/SettingsActionDialogs";
import styles from "./AccountPage.module.css";

const MAX_PROFILE_IMAGE_BYTES = 1024 * 1024;
const PROFILE_IMAGE_COOLDOWN_MS = 30 * 1000;

type AccountPageProps = {
  profile: CurrentUserProfile | undefined;
  onAction: (action: SettingsAction) => void;
};

export function AccountPage({ profile, onAction }: AccountPageProps) {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(profile?.name ?? "");
  const [savedName, setSavedName] = useState((profile?.name ?? "").trim());
  const [avatarBusy, setAvatarBusy] = useState(false);
  const profileImageChangedAt = profile?.profileImageLastChangedAt
    ? Date.parse(profile.profileImageLastChangedAt)
    : Number.NaN;
  const profileImageCooldownUntil = Number.isFinite(profileImageChangedAt)
    ? profileImageChangedAt + PROFILE_IMAGE_COOLDOWN_MS
    : 0;
  const [cooldownClock, setCooldownClock] = useState<number | null>(null);
  const profileMutation = useMutation({
    mutationFn: updateAccountProfile,
    onSuccess: (result) => {
      const queryKey = currentUserQueryKeys.profile;
      const currentProfile = queryClient.getQueryData<CurrentUserProfile>(queryKey);
      if (!currentProfile) {
        void queryClient.invalidateQueries({ queryKey });
        return;
      }

      queryClient.setQueryData<CurrentUserProfile>(queryKey, {
        ...currentProfile,
        ...result.user,
      });
    },
  });

  const initials = (profile?.name || profile?.email || "U").trim().charAt(0).toUpperCase();
  const avatarSrc = resolveProfileImageSrc(profile?.profile);
  const normalizedName = name.trim();
  const nameHasChanged = normalizedName !== savedName;
  const cooldownChecking = profileImageCooldownUntil > 0 && cooldownClock === null;
  const cooldownSecondsRemaining = cooldownClock === null
    ? Math.ceil(PROFILE_IMAGE_COOLDOWN_MS / 1000)
    : Math.max(0, Math.ceil((profileImageCooldownUntil - cooldownClock) / 1000));
  const profileImageCooldownActive = cooldownChecking || cooldownSecondsRemaining > 0;
  const cooldownDuration = formatCooldownDuration(cooldownSecondsRemaining);

  useEffect(() => {
    const updateClock = () => {
      setCooldownClock(Date.now());
    };
    updateClock();
    if (profileImageCooldownUntil <= Date.now()) return;

    const timer = window.setInterval(() => {
      updateClock();
      if (Date.now() >= profileImageCooldownUntil) window.clearInterval(timer);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [profileImageCooldownUntil]);

  function rejectProfileImageChangeDuringCooldown() {
    if (!profileImageCooldownActive) return false;
    showError(`You can change your profile image again in ${cooldownChecking ? "30 seconds" : cooldownDuration}.`);
    return true;
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      showError("Display name cannot be empty.");
      return;
    }
    if (cleanName === savedName) return;

    try {
      await profileMutation.mutateAsync({ name: cleanName });
      setName(cleanName);
      setSavedName(cleanName);
      showSuccess({ title: "Profile updated", message: "Your display name was saved." });
    } catch (cause) {
      showError({ title: "Could not save profile", message: cause instanceof Error ? cause.message : "Try again." });
    }
  }

  async function saveAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    if (rejectProfileImageChangeDuringCooldown()) return;
    if (!("image/png" === file.type || "image/jpeg" === file.type || "image/webp" === file.type)) {
      showError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size > MAX_PROFILE_IMAGE_BYTES) {
      showError("Profile images must be 1 MB or smaller.");
      return;
    }

    setAvatarBusy(true);
    const imageUrl = URL.createObjectURL(file);
    try {
      const image = document.createElement("img");
      image.src = imageUrl;
      await image.decode();
      if (image.naturalWidth > 12_000 || image.naturalHeight > 12_000 || image.naturalWidth * image.naturalHeight > 50_000_000) {
        throw new Error("Choose an image with dimensions below 12,000 × 12,000 pixels.");
      }
      const square = Math.min(image.naturalWidth, image.naturalHeight);
      if (!square) throw new Error("This image could not be processed.");
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 320;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Image processing is unavailable in this browser.");
      context.drawImage(image, (image.naturalWidth - square) / 2, (image.naturalHeight - square) / 2, square, square, 0, 0, 320, 320);
      const profileImage = canvas.toDataURL("image/jpeg", 0.88);
      if (getDataUrlByteLength(profileImage) > MAX_PROFILE_IMAGE_BYTES) {
        throw new Error("The processed profile image exceeds the 1 MB limit. Choose a simpler image and try again.");
      }
      await profileMutation.mutateAsync({ profile: profileImage });
      showSuccess({ title: "Photo updated", message: "Your profile photo was saved." });
    } catch (cause) {
      showError({ title: "Could not update photo", message: cause instanceof Error ? cause.message : "Choose another image and try again." });
    } finally {
      URL.revokeObjectURL(imageUrl);
      setAvatarBusy(false);
    }
  }

  async function resetAvatar() {
    if (rejectProfileImageChangeDuringCooldown()) return;
    setAvatarBusy(true);
    try {
      await profileMutation.mutateAsync({ profile: null });
      showSuccess({ title: "Photo reset", message: "Your generated profile avatar is restored." });
    } catch (cause) {
      showError({ title: "Could not reset photo", message: cause instanceof Error ? cause.message : "Try again." });
    } finally {
      setAvatarBusy(false);
    }
  }

  return (
    <div className={styles.page} aria-label="Account settings">
      <div className={styles.topGrid}>
        <section className={`${styles.card} ${styles.profileCard}`} data-radius-surface="card" aria-labelledby="profile-title">
          <div className={styles.sectionHeader}>
            <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true"><UserRound /></span>
            <div><h2 id="profile-title">Your profile</h2><p>Manage your profile photo and display name.</p></div>
          </div>

          <div className={styles.profileRow}>
            {avatarSrc ? <img alt="" className={styles.avatar} height={68} src={avatarSrc} width={68} referrerPolicy="no-referrer" /> : <span className={`${styles.avatar} ${styles.avatarFallback}`} aria-hidden="true">{initials}</span>}
            <div className={styles.profileCopy}>
              <div className={styles.profileNameLine}><h3>{profile?.name || "Your account"}</h3><span className={styles.roleBadge}>{profile?.role ?? "User"}</span>{profile?.plan === "free" ? <span className={styles.roleBadge}>Free plan</span> : null}</div>
              <p>{profile?.email || "Account email unavailable"}</p>
            </div>
            <div className={styles.avatarActions} data-cooldown={profileImageCooldownActive && !avatarBusy}>
              <input ref={fileInputRef} accept="image/png,image/jpeg,image/webp" className={styles.hiddenInput} type="file" disabled={avatarBusy || profileImageCooldownActive} onChange={saveAvatar} />
              <button className={styles.secondaryButton} disabled={avatarBusy || profileImageCooldownActive} title={profileImageCooldownActive ? `Try again in ${cooldownChecking ? "30 seconds" : cooldownDuration}` : "Upload a PNG, JPEG, or WebP image up to 1 MB"} type="button" onClick={() => fileInputRef.current?.click()}><Upload aria-hidden="true" /><span>{avatarBusy ? "Saving…" : "Upload photo"}</span></button>
              <button className={styles.iconButton} aria-label="Reset profile photo" disabled={avatarBusy || profileImageCooldownActive} title={profileImageCooldownActive ? `Try again in ${cooldownChecking ? "30 seconds" : cooldownDuration}` : "Reset avatar"} type="button" onClick={() => void resetAvatar()}><RefreshCw aria-hidden="true" /></button>
            </div>
          </div>
          {profileImageCooldownActive ? <p className={styles.avatarCooldown} role="status">You can change your profile image again in {cooldownChecking ? "30 seconds" : cooldownDuration}.</p> : null}

          <div className={styles.profileEditor}>
            <form className={styles.nameForm} onSubmit={(event) => void saveName(event)}>
              <label htmlFor="settings-display-name">Display name</label>
              <div>
                <input id="settings-display-name" maxLength={100} value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
                <button aria-busy={profileMutation.isPending} className={styles.primaryButton} disabled={profileMutation.isPending || !normalizedName || !nameHasChanged} type="submit">{profileMutation.isPending ? <LoaderCircle className={styles.spin} aria-hidden="true" /> : <Save aria-hidden="true" />}<span>{profileMutation.isPending ? "Saving…" : "Save name"}</span></button>
              </div>
            </form>
          </div>
          <ImportAllowanceMeter userId={profile?.id} />
        </section>

        <section className={`${styles.card} ${styles.storagePanel}`} data-radius-surface="card" aria-labelledby="storage-title">
          <div className={styles.storageHeader}>
            <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true"><Database /></span>
            <div><h2 id="storage-title">Storage usage</h2><p>Account-wide storage summary</p></div>
            <span className={styles.usageBadge}>Account storage</span>
          </div>
          <div className={styles.storageMetrics}>
            <div><span>Used space</span><strong>{profile?.storage ? formatFileSize(profile.storage.usedInBytes) : "—"}</strong></div>
            <div><span>Remaining space</span><strong>{profile?.storage ? formatFileSize(profile.storage.availableInBytes) : "—"}</strong></div>
          </div>
          <StorageMeter storage={profile?.storage} />
          <div className={styles.storageGuide}>
            <h3>About your storage</h3>
            <ul>
              <li>
                <Database aria-hidden="true" />
                <div><strong>One space for all your files</strong><p>Device uploads and cloud imports use the same account storage.</p></div>
              </li>
              <li>
                <Trash2 aria-hidden="true" />
                <div><strong>Trash still uses space</strong><p>Permanently delete files from Trash to free up storage.</p></div>
              </li>
            </ul>
          </div>
        </section>
      </div>

      <section className={`${styles.card} ${styles.detailsCard}`} data-radius-surface="card" aria-labelledby="account-details-title">
        <div className={styles.sectionHeader}>
          <span className={styles.sectionIcon} data-settings-neutral-icon="" aria-hidden="true"><Info /></span>
          <div><h2 id="account-details-title">Account details</h2><p>Membership and account status.</p></div>
        </div>
        <div className={styles.detailsGrid}>
          <div><span>User ID</span><strong title={profile?.id}>{profile?.id || "—"}</strong></div>
          <div><span>Role access</span><strong>{profile?.role || "User"}</strong></div>
          <div><span>Subscription</span><strong>{profile?.plan === "free" ? "Free plan" : "—"}</strong></div>
          <div><span>Primary email</span><strong title={profile?.email}>{profile?.email || "—"}</strong></div>
          <div><span>Joined</span><strong>{formatJoinedDate(profile?.createdAt, profile?.id)}</strong></div>
          <div><span>Account status</span><strong className={styles.activeStatus}><i aria-hidden="true" />Active</strong></div>
        </div>
      </section>

      <section className={`${styles.card} ${styles.deleteCard}`} data-radius-surface="card" data-glass-appearance="custom" aria-labelledby="danger-zone-title">
        <div className={styles.deleteHeader}>
          <span className={`${styles.sectionIcon} ${styles.deleteSectionIcon}`} aria-hidden="true"><Trash2 /></span>
          <div><h2 id="danger-zone-title">Danger zone</h2><p>Transfer your files or permanently remove your account.</p></div>
        </div>

        <div className={styles.deleteNotice} data-radius-surface="nested-card" data-glass-appearance="custom">
          <AlertTriangle aria-hidden="true" />
          <p>These actions cannot be undone. Review your files before continuing.</p>
        </div>

        <div className={`${styles.dangerActions} ${styles.transferAction}`}>
          <div><strong>Transfer &amp; delete account</strong><span>Hand off your files to another registered user. Your account is deleted after confirmation.</span></div>
          <button className={styles.transferButton} type="button" onClick={() => onAction({ type: "transfer" })}><ArrowRightLeft aria-hidden="true" /><span>Transfer account</span></button>
        </div>
        <div className={`${styles.dangerActions} ${styles.finalDangerAction}`}>
          <div><strong>Delete account</strong><span>Verify with a one-time code to permanently delete your account and data.</span></div>
          <button className={styles.deleteButton} type="button" onClick={() => onAction({ type: "delete" })}><Trash2 aria-hidden="true" /><span>Delete account</span></button>
        </div>
      </section>
    </div>
  );
}

function formatJoinedDate(value: string | undefined, userId: string | undefined) {
  const storedTimestamp = value ? Date.parse(value) : Number.NaN;
  const objectIdTimestamp = userId && /^[a-f\d]{24}$/i.test(userId)
    ? Number.parseInt(userId.slice(0, 8), 16) * 1000
    : Number.NaN;
  const timestamp = Number.isFinite(storedTimestamp) ? storedTimestamp : objectIdTimestamp;
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(timestamp)
    : "Date unavailable";
}

function formatCooldownDuration(seconds: number) {
  if (seconds >= 60) {
    const minutes = Math.ceil(seconds / 60);
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${seconds} second${seconds === 1 ? "" : "s"}`;
}

function getDataUrlByteLength(dataUrl: string) {
  const separatorIndex = dataUrl.indexOf(",");
  if (separatorIndex < 0) return Number.POSITIVE_INFINITY;
  const base64 = dataUrl.slice(separatorIndex + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor(base64.length * 3 / 4) - padding);
}


