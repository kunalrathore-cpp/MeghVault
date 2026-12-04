
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRightLeft, LoaderCircle, Mail, ShieldAlert, Trash2, X } from "lucide-react";
import type { CurrentUserProfile } from "@/lib/api/user-profile";
import {
  confirmAccountDeletion, confirmNewEmailOtp, confirmOwnershipTransfer,
  requestAccountDeletionOtp, requestEmailChangeOtp, requestOwnershipTransferOtp,
  resendNewEmailOtp, verifyCurrentEmailOtp,
} from "@/lib/api/account-settings";
import { revokeOtherSessions, revokeUserSession } from "@/lib/api/sessions";
import { currentUserQueryKeys } from "@/lib/query-keys";
import { useToastStore } from "@/stores/toast.store";
import styles from "./SettingsActionDialogs.module.css";

export type SettingsAction =
  | { type: "logout" }
  | { type: "logout-others" }
  | { type: "revoke-session"; sessionId: string; deviceLabel: string }
  | { type: "change-email" }
  | { type: "transfer"; initialEmail?: string }
  | { type: "delete" };

type DialogAction = Exclude<SettingsAction, { type: "logout" }>;

export function SettingsActionDialog({
  action,
  profile,
  onClose,
  onStartTransfer,
}: {
  action: DialogAction;
  profile: CurrentUserProfile | undefined;
  onClose: () => void;
  onStartTransfer: (email: string) => void;
}) {
  if (action.type === "logout-others") return <LogoutOthersDialog profile={profile} onClose={onClose} />;
  if (action.type === "revoke-session") return <RevokeSessionDialog action={action} profile={profile} onClose={onClose} />;
  if (action.type === "change-email") return <ChangeEmailDialog profile={profile} onClose={onClose} onStartTransfer={onStartTransfer} />;
  return <AccountOperationDialog action={action} profile={profile} onClose={onClose} />;
}

function DialogFrame({ title, children, onClose, busy = false, danger = false }: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  danger?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    function onCancel(event: Event) {
      if (busy) event.preventDefault();
      else onClose();
    }
    dialog?.addEventListener("cancel", onCancel);
    return () => dialog?.removeEventListener("cancel", onCancel);
  }, [busy, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <dialog ref={dialogRef} aria-labelledby="settings-action-title" className={styles.dialog} data-danger={danger || undefined} onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
        <header className={styles.header}>
          <div><h2 id="settings-action-title">{title}</h2></div>
          <button aria-label="Close dialog" className={styles.closeButton} disabled={busy} onClick={onClose} type="button"><X aria-hidden="true" /></button>
        </header>
        <div className={styles.body}>{children}</div>
    </dialog>,
    document.body,
  );
}

function DialogError({ children }: { children: string }) {
  return <p className={styles.error} role="alert"><AlertTriangle aria-hidden="true" />{children}</p>;
}

function DialogActions({ children }: { children: ReactNode }) {
  return <footer className={styles.actions}>{children}</footer>;
}

function SecondaryButton({ children, onClick, disabled = false }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return <button className={styles.secondaryButton} disabled={disabled} onClick={onClick} type="button">{children}</button>;
}

function SubmitButton({ children, busy, danger = false }: { children: ReactNode; busy: boolean; danger?: boolean }) {
  return <button className={danger ? styles.dangerButton : styles.primaryButton} disabled={busy} type="submit">{busy ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : null}{children}</button>;
}

function LogoutOthersDialog({ profile, onClose }: { profile: CurrentUserProfile | undefined; onClose: () => void }) {
  const queryClient = useQueryClient();
  const showError = useToastStore((state) => state.showError);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const mutation = useMutation({ mutationFn: revokeOtherSessions });
  async function confirm(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await mutation.mutateAsync();
      if (profile?.id) await queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.sessions(profile.id) });
      showSuccess({ title: "Other sessions signed out", message: result.message });
      onClose();
    } catch (cause) {
      showError({ title: "Could not sign out other devices", message: cause instanceof Error ? cause.message : "Try again." });
    }
  }
  return <DialogFrame title="Sign out other devices" danger busy={mutation.isPending} onClose={onClose}>
    <form onSubmit={(event) => void confirm(event)}>
      <p className={styles.description}>Other devices will lose access to <strong>{profile?.email || "your account"}</strong> on their next request. This browser stays signed in.</p>
      {mutation.error ? <DialogError>{mutation.error.message}</DialogError> : null}
      <DialogActions><SecondaryButton disabled={mutation.isPending} onClick={onClose}>Cancel</SecondaryButton><SubmitButton busy={mutation.isPending} danger>Sign out other devices</SubmitButton></DialogActions>
    </form>
  </DialogFrame>;
}

function RevokeSessionDialog({ action, profile, onClose }: {
  action: Extract<SettingsAction, { type: "revoke-session" }>;
  profile: CurrentUserProfile | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const showError = useToastStore((state) => state.showError);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const mutation = useMutation({ mutationFn: () => revokeUserSession(action.sessionId) });

  async function confirm(event: FormEvent) {
    event.preventDefault();
    try {
      const result = await mutation.mutateAsync();
      if (profile?.id) await queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.sessions(profile.id) });
      showSuccess({ title: "Session signed out", message: result.message });
      onClose();
    } catch (cause) {
      showError({ title: "Could not sign out this device", message: cause instanceof Error ? cause.message : "Try again." });
    }
  }

  return <DialogFrame title="Sign out this device?" danger busy={mutation.isPending} onClose={onClose}>
    <form onSubmit={(event) => void confirm(event)}>
      <p className={styles.description}><strong>{action.deviceLabel}</strong> will lose access to your MeghVault account on its next request. Your current browser remains signed in.</p>
      {mutation.error ? <DialogError>{mutation.error.message}</DialogError> : null}
      <DialogActions><SecondaryButton disabled={mutation.isPending} onClick={onClose}>Keep session</SecondaryButton><SubmitButton busy={mutation.isPending} danger>Sign out device</SubmitButton></DialogActions>
    </form>
  </DialogFrame>;
}

function ChangeEmailDialog({ profile, onClose, onStartTransfer }: {
  profile: CurrentUserProfile | undefined;
  onClose: () => void;
  onStartTransfer: (email: string) => void;
}) {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [newEmail, setNewEmail] = useState("");
  const [oldOtp, setOldOtp] = useState("");
  const [newOtp, setNewOtp] = useState("");
  const [changeToken, setChangeToken] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState("");
  const requestMutation = useMutation({ mutationFn: requestEmailChangeOtp });
  const verifyMutation = useMutation({ mutationFn: ({ email, otp }: { email: string; otp: string }) => verifyCurrentEmailOtp(email, otp) });
  const resendMutation = useMutation({ mutationFn: ({ email, token }: { email: string; token: string }) => resendNewEmailOtp(email, token) });
  const confirmMutation = useMutation({ mutationFn: ({ email, otp, token }: { email: string; otp: string; token: string }) => confirmNewEmailOtp(email, otp, token) });
  const busy = requestMutation.isPending || verifyMutation.isPending || resendMutation.isPending || confirmMutation.isPending;

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const email = newEmail.trim().toLowerCase();
    try {
      if (step === 1) {
        if (!email || email === profile?.email?.toLowerCase()) throw new Error("Enter a different email address.");
        const result = await requestMutation.mutateAsync(email);
        if (result.exists === true && result.canMigrate === true) {
          setError("That email already belongs to a MeghVault user. Transfer your account to that user instead.");
          return;
        }
        setStep(2);
        setResendSeconds(60);
        showSuccess({ title: "Verification sent", message: `A code was sent to ${profile?.email}.` });
      } else if (step === 2) {
        if (!/^\d{6}$/.test(oldOtp)) throw new Error("Enter the 6-digit code sent to your current email.");
        const result = await verifyMutation.mutateAsync({ email, otp: oldOtp });
        if (typeof result.changeToken !== "string" || !result.changeToken) throw new Error("The email service returned an invalid verification session.");
        setChangeToken(result.changeToken);
        setStep(3);
        setResendSeconds(60);
        showSuccess({ title: "Current email verified", message: `A new verification code was sent to ${email}.` });
      } else {
        if (!/^\d{6}$/.test(newOtp)) throw new Error("Enter the 6-digit code sent to your new email.");
        await confirmMutation.mutateAsync({ email, otp: newOtp, token: changeToken });
        await queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.profile });
        showSuccess({ title: "Email updated", message: `Your account email is now ${email}.` });
        onClose();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change email. Please try again.");
    }
  }

  async function resendCode() {
    setError("");
    try {
      if (step === 2) {
        const result = await requestMutation.mutateAsync(newEmail.trim().toLowerCase());
        if (result.exists === true && result.canMigrate === true) {
          setStep(1);
          setError("That email now belongs to a MeghVault user. Transfer your account to that user instead.");
          return;
        }
      }
      else if (step === 3) await resendMutation.mutateAsync({ email: newEmail.trim().toLowerCase(), token: changeToken });
      setResendSeconds(60);
      showSuccess({ title: "Code sent", message: step === 2 ? `A new code was sent to ${profile?.email}.` : `A new code was sent to ${newEmail}.` });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not resend the code.");
    }
  }

  return <DialogFrame title="Change account email" busy={busy} onClose={onClose}>
    <form onSubmit={(event) => void handleSubmit(event)}>
      <p className={styles.description}>{step === 1 ? `Enter a new email. We will first verify the change using your current address (${profile?.email || "account email"}). Linked Google and GitHub sign-ins are cleared after the email change.` : step === 2 ? `Enter the 6-digit code sent to ${profile?.email}.` : `Enter the 6-digit code sent to ${newEmail}.`}</p>
      {step === 1 ? <label className={styles.field}>New email<input autoComplete="email" autoFocus type="email" required maxLength={254} value={newEmail} onChange={(event) => setNewEmail(event.target.value)} /></label> : <label className={styles.field}>{step === 2 ? "Current email verification code" : "New email verification code"}<input autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={step === 2 ? oldOtp : newOtp} onChange={(event) => (step === 2 ? setOldOtp(event.target.value.replace(/\D/g, "")) : setNewOtp(event.target.value.replace(/\D/g, "")))} /></label>}
      {error ? <DialogError>{error}</DialogError> : null}
      {error.includes("already belongs") ? <button className={styles.inlineLink} type="button" onClick={() => onStartTransfer(newEmail.trim().toLowerCase())}>Transfer account to this user</button> : null}
      {step > 1 ? <button className={styles.inlineLink} type="button" disabled={resendSeconds > 0 || busy} onClick={() => void resendCode()}>{resendSeconds > 0 ? `Resend code in ${resendSeconds}s` : "Resend code"}</button> : null}
      <DialogActions><SecondaryButton disabled={busy} onClick={onClose}>Cancel</SecondaryButton><SubmitButton busy={busy}>{step === 1 ? <><Mail aria-hidden="true" />Send verification code</> : step === 2 ? "Verify current email" : "Confirm new email"}</SubmitButton></DialogActions>
    </form>
  </DialogFrame>;
}

function AccountOperationDialog({ action, profile, onClose }: {
  action: Extract<DialogAction, { type: "transfer" | "delete" }>;
  profile: CurrentUserProfile | undefined;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const flashToast = useToastStore((state) => state.flashToast);
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState(action.type === "transfer" ? action.initialEmail ?? "" : "");
  const [confirmationText, setConfirmationText] = useState("");
  const [otp, setOtp] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState("");
  const requestTransfer = useMutation({ mutationFn: requestOwnershipTransferOtp });
  const confirmTransfer = useMutation({ mutationFn: ({ targetEmail, code }: { targetEmail: string; code: string }) => confirmOwnershipTransfer(targetEmail, code) });
  const requestDelete = useMutation({ mutationFn: requestAccountDeletionOtp });
  const confirmDelete = useMutation({ mutationFn: ({ code, phrase }: { code: string; phrase: string }) => confirmAccountDeletion(code, phrase) });
  const busy = requestTransfer.isPending || confirmTransfer.isPending || requestDelete.isPending || confirmDelete.isPending;

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      if (step === 1) {
        if (action.type === "transfer") {
          const cleanEmail = email.trim().toLowerCase();
          if (!cleanEmail || cleanEmail === profile?.email?.toLowerCase()) throw new Error("Enter another registered user’s email address.");
          const result = await requestTransfer.mutateAsync(cleanEmail);
          if (result.recipient && typeof result.recipient === "object" && "email" in result.recipient && typeof result.recipient.email === "string") setEmail(result.recipient.email);
          showSuccess({ title: "Verification sent", message: typeof result.message === "string" ? result.message : "A transfer code was sent to your current email." });
        } else {
          const expected = profile?.email?.toLowerCase();
          const provided = confirmationText.trim().toLowerCase();
          if (provided !== "delete" && (!expected || provided !== expected)) throw new Error(`Type ${profile?.email || "DELETE"} or DELETE to continue.`);
          const result = await requestDelete.mutateAsync();
          showSuccess({ title: "Verification sent", message: typeof result.message === "string" ? result.message : "A deletion code was sent to your account email." });
        }
        setStep(2);
        setResendSeconds(60);
      } else {
        if (!/^\d{6}$/.test(otp)) throw new Error("Enter the 6-digit verification code.");
        if (action.type === "transfer") {
          const targetEmail = email.trim().toLowerCase();
          const result = await confirmTransfer.mutateAsync({ targetEmail, code: otp });
          flashToast({ title: "Account transferred", message: typeof result.message === "string" ? result.message : `Ownership was transferred to ${targetEmail}.`, type: "success", duration: 7000 });
          await queryClient.cancelQueries();
          queryClient.clear();
          window.location.replace("/auth?message=" + encodeURIComponent("Ownership transfer completed. Your account has been deleted."));
        } else {
          const result = await confirmDelete.mutateAsync({ code: otp, phrase: confirmationText.trim() });
          flashToast({ title: "Account deleted", message: typeof result.message === "string" ? result.message : "Your account and its associated data were permanently deleted.", type: "success", duration: 7000 });
          await queryClient.cancelQueries();
          queryClient.clear();
          window.location.replace("/auth?deleted=true");
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This request failed. Please try again.");
    }
  }

  async function resend() {
    if (resendSeconds > 0 || busy) return;
    setError("");
    try {
      if (action.type === "transfer") {
        const result = await requestTransfer.mutateAsync(email.trim().toLowerCase());
        showSuccess({ title: "Code sent", message: typeof result.message === "string" ? result.message : "A new transfer code was sent." });
      } else {
        const result = await requestDelete.mutateAsync();
        showSuccess({ title: "Code sent", message: typeof result.message === "string" ? result.message : "A new deletion code was sent." });
      }
      setResendSeconds(60);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not resend the verification code.");
    }
  }

  const transfer = action.type === "transfer";
  const title = transfer ? "Transfer & delete account" : "Delete account permanently";
  return <DialogFrame danger busy={busy} title={title} onClose={onClose}>
    <form onSubmit={(event) => void handleSubmit(event)}>
      {step === 1 ? <>
        <div className={styles.warning}><ShieldAlert aria-hidden="true" /><p>{transfer ? "All files, folders, and shared items will be transferred to the recipient as a folder. Your account is permanently deleted after confirmation." : "Your account, profile, files, folders, and shared links will be permanently deleted. This cannot be undone."}</p></div>
        {transfer ? <label className={styles.field}>Recipient email<input autoFocus autoComplete="email" type="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label> : <label className={styles.field}>Type your account email or DELETE<input autoFocus autoComplete="off" required value={confirmationText} onChange={(event) => setConfirmationText(event.target.value)} /></label>}
      </> : <>
        <p className={styles.description}>Enter the 6-digit code sent to <strong>{profile?.email}</strong> to {transfer ? "confirm the ownership transfer" : "permanently delete your account"}.</p>
        <label className={styles.field}>Verification code<input autoFocus inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))} /></label>
        <button className={styles.inlineLink} disabled={resendSeconds > 0 || busy} onClick={() => void resend()} type="button">{resendSeconds > 0 ? `Resend code in ${resendSeconds}s` : "Resend code"}</button>
      </>}
      {error ? <DialogError>{error}</DialogError> : null}
      <DialogActions><SecondaryButton disabled={busy} onClick={onClose}>Cancel</SecondaryButton><SubmitButton busy={busy} danger>{step === 1 ? "Send verification code" : transfer ? <><ArrowRightLeft aria-hidden="true" />Transfer &amp; delete</> : <><Trash2 aria-hidden="true" />Delete permanently</>}</SubmitButton></DialogActions>
    </form>
  </DialogFrame>;
}
