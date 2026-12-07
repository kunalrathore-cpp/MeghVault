import { getPublicEnv } from "@/lib/env";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { authenticateWithEmailCode, AuthApiError, sendEmailVerificationCode } from "@/lib/api/auth";
import { getApiBaseUrl, getOAuthStartUrl, type OAuthProvider } from "@/lib/auth/config";
import { isOAuthSignInError, isOAuthSignInSuccess } from "@/lib/auth/oauth-callback";
import {
  emailSchema,
  getEmailError,
  verificationCodeSchema,
} from "@/lib/validation/auth";
import { Button } from "@/components/ui/Button";
import { useToastStore } from "@/stores/toast.store";
import {
  ArrowRightIcon,
  CloudIcon,
  GithubIcon,
  GoogleIcon,
  MailIcon,
  ShieldIcon,
  UploadIcon,
} from "@/components/ui/Icons";
import styles from "./AuthForm.module.css";
import { TurnstileChallenge } from "./TurnstileChallenge";

type AuthStep = "email" | "code";
type OtpStatus = "idle" | "sent" | "expired" | "success";
type Notice = { type: "info" | "error"; text: string };
const OTP_DURATION_SECONDS = 3 * 60;
const OTP_RESEND_COOLDOWN_SECONDS = 60;

const providers: readonly {
  provider: OAuthProvider;
  label: string;
  icon: typeof GoogleIcon;
}[] = [
  { provider: "google", label: "Continue with Google", icon: GoogleIcon },
  { provider: "github", label: "Continue with GitHub", icon: GithubIcon },
];

function getAuthErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "Please try again.";
  return message === "AUTH_API_NOT_CONFIGURED"
    ? "Add NEXT_PUBLIC_API_BASE_URL to connect the authentication service."
    : message;
}

function formatOtpTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function AuthForm({ returnTo = "/" }: { returnTo?: string }) {
  const navigate = useNavigate();
  const turnstileEnabled = Boolean(getPublicEnv("TURNSTILE_SITE_KEY"));
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challengeVersion, setChallengeVersion] = useState(0);
  const [step, setStep] = useState<AuthStep>("email");
  const [email, setEmail] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [otpStatus, setOtpStatus] = useState<OtpStatus>("idle");
  const [otpSecondsRemaining, setOtpSecondsRemaining] = useState(0);
  const [resendSecondsRemaining, setResendSecondsRemaining] = useState(0);
  const [emailTouched, setEmailTouched] = useState(false);
  const [otpTouched, setOtpTouched] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const otpDeadline = useRef(0);
  const resendDeadline = useRef(0);
  const oauthPopup = useRef<Window | null>(null);
  const oauthOrigin = useRef<string | null>(null);

  useEffect(() => {
    function handleOAuthResult(data: unknown) {
      if (!data || typeof data !== "object" || !("type" in data) || typeof data.type !== "string") return;

      if (isOAuthSignInSuccess(data.type)) {
        setNotice(null);
        useToastStore.getState().showSuccess({ title: "Signed in", message: "Your MeghVault workspace is ready." });
        navigate(returnTo, { replace: true });
        return;
      }

      if (isOAuthSignInError(data.type)) {
        const error = "error" in data && typeof data.error === "string" && data.error.trim()
          ? data.error.trim().slice(0, 300)
          : "OAuth sign-in failed. Please try again.";
        setNotice({ type: "error", text: error });
        useToastStore.getState().showError({ title: "Sign-in failed", message: error });
      }
    }

    function handleWindowMessage(event: MessageEvent<unknown>) {
      if (event.source !== oauthPopup.current) return;
      if (event.origin !== window.location.origin && event.origin !== oauthOrigin.current) return;
      handleOAuthResult(event.data);
    }

    const channel = typeof BroadcastChannel === "undefined"
      ? null
      : new BroadcastChannel("meghvault-oauth");
    if (channel) channel.onmessage = (event: MessageEvent<unknown>) => handleOAuthResult(event.data);
    window.addEventListener("message", handleWindowMessage);

    return () => {
      window.removeEventListener("message", handleWindowMessage);
      channel?.close();
    };
  }, [returnTo, navigate]);

  useEffect(() => {
    if (step !== "code" || otpStatus !== "sent") return;

    const timerId = window.setInterval(() => {
      const remaining = Math.max(Math.ceil((otpDeadline.current - Date.now()) / 1000), 0);
      setOtpSecondsRemaining(remaining);
      if (remaining === 0) setOtpStatus("expired");
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [otpStatus, step]);

  useEffect(() => {
    if (resendSecondsRemaining <= 0) return;

    const timerId = window.setTimeout(() => {
      setResendSecondsRemaining(
        Math.max(Math.ceil((resendDeadline.current - Date.now()) / 1000), 0),
      );
    }, 1000);

    return () => window.clearTimeout(timerId);
  }, [resendSecondsRemaining]);

  function setResendCooldown(seconds = OTP_RESEND_COOLDOWN_SECONDS) {
    const cooldown = Math.max(0, Math.ceil(seconds));
    resendDeadline.current = Date.now() + cooldown * 1000;
    setResendSecondsRemaining(cooldown);
  }

  function applyServerCooldown(error: unknown) {
    if (error instanceof AuthApiError && error.retryAfterSeconds) {
      setResendCooldown(error.retryAfterSeconds);
    }
  }

  function resetCodeStep() {
    setStep("email");
    resendDeadline.current = 0;
    setResendSecondsRemaining(0);
    setVerificationCode("");
    setOtpStatus("idle");
    setOtpSecondsRemaining(0);
    setOtpTouched(false);
    setOtpError(null);
    setNotice(null);
  }

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (isSubmitting) return;
    if (turnstileEnabled && !turnstileToken) { setNotice({ type: "error", text: "Complete the security check first." }); return; }
    setEmailTouched(true);
    setNotice(null);

    const result = emailSchema.safeParse({ email });
    if (!result.success) {
      setEmailError(getEmailError(email));
      return;
    }

    const normalizedEmail = result.data.email;
    setEmail(normalizedEmail);
    setEmailError(null);
    setIsSubmitting(true);
    try {
      await sendEmailVerificationCode({ email: normalizedEmail, ...(turnstileToken ? { turnstileToken } : {}) });
      setVerificationCode("");
      otpDeadline.current = Date.now() + OTP_DURATION_SECONDS * 1000;
      setResendCooldown();
      setOtpStatus("sent");
      setOtpSecondsRemaining(OTP_DURATION_SECONDS);
      setStep("code");
      setNotice(null);
      useToastStore.getState().showSuccess({ title: "Code sent", message: `Check ${normalizedEmail} for your verification code.` });
    } catch (error) {
      applyServerCooldown(error);
      const message = getAuthErrorMessage(error);
      setNotice({ type: "error", text: message });
      useToastStore.getState().showError({ title: "Could not send code", message });
    } finally {
      setIsSubmitting(false);
      setTurnstileToken(null);
      setChallengeVersion((version) => version + 1);
    }
  }

  async function resendCode() {
    if (isSubmitting || resendSecondsRemaining > 0) return;
    if (turnstileEnabled && !turnstileToken) { setNotice({ type: "error", text: "Complete the security check first." }); return; }
    setNotice(null);
    setIsSubmitting(true);
    try {
      const payload = { email, ...(turnstileToken ? { turnstileToken } : {}) };
      await sendEmailVerificationCode(payload);
      setVerificationCode("");
      otpDeadline.current = Date.now() + OTP_DURATION_SECONDS * 1000;
      setResendCooldown();
      setOtpStatus("sent");
      setOtpSecondsRemaining(OTP_DURATION_SECONDS);
      useToastStore.getState().showSuccess({ title: "New code sent", message: `Check ${email} for your verification code.` });
    } catch (error) {
      applyServerCooldown(error);
      const message = getAuthErrorMessage(error);
      setNotice({ type: "error", text: message });
      useToastStore.getState().showError({ title: "Could not resend code", message });
    } finally {
      setIsSubmitting(false);
      setTurnstileToken(null);
      setChallengeVersion((version) => version + 1);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setOtpTouched(true);
    setNotice(null);

    if (otpStatus !== "sent" || otpSecondsRemaining === 0) {
      setOtpStatus("expired");
      setOtpSecondsRemaining(0);
      return;
    }

    const result = verificationCodeSchema.safeParse(verificationCode);
    if (!result.success) {
      setOtpError(result.error.issues[0]?.message ?? "Enter the 6-digit verification code.");
      return;
    }

    setOtpError(null);
    setIsSubmitting(true);
    try {
      const payload = { email, code: result.data };
      await authenticateWithEmailCode(payload);
      setOtpStatus("success");
      useToastStore.getState().showSuccess({ title: "Signed in", message: "Your MeghVault workspace is ready." });
      navigate(returnTo, { replace: true });
    } catch (error) {
      const message = getAuthErrorMessage(error);
      if (error instanceof AuthApiError && error.code === "OTP_EXPIRED") {
        setOtpStatus("expired");
        setOtpSecondsRemaining(0);
      }
      setNotice({ type: "error", text: message });
      useToastStore.getState().showError({ title: "Verification failed", message });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleOAuth(provider: OAuthProvider) {
    const startUrl = getOAuthStartUrl(provider);
    if (startUrl) {
      oauthOrigin.current = new URL(startUrl, getApiBaseUrl() || window.location.origin).origin;
      const popupWidth = 520;
      const popupHeight = 680;
      const popupLeft = Math.round(
        window.screenX + (window.outerWidth - popupWidth) / 2,
      );
      const popupTop = Math.round(
        window.screenY + (window.outerHeight - popupHeight) / 2,
      );
      const popupFeatures = [
        "popup=yes",
        "width=" + popupWidth,
        "height=" + popupHeight,
        "left=" + popupLeft,
        "top=" + popupTop,
        "resizable=yes",
        "scrollbars=yes",
      ].join(",");
      oauthPopup.current = window.open(
        startUrl,
        "meghvault-oauth",
        popupFeatures,
      );
      if (!oauthPopup.current) window.location.assign(startUrl);
      return;
    }
    setNotice({
      type: "info",
      text: "Add NEXT_PUBLIC_API_BASE_URL to connect OAuth sign-in.",
    });
  }

  const isCodeStep = step === "code";
  const heading = "Welcome to MeghVault";
  const actionLabel = "Send verification code";
  const isEmailValid = emailSchema.safeParse({ email }).success;
  const isOtpValid = verificationCodeSchema.safeParse(verificationCode).success;
  const successMessage = "Authentication complete. Redirecting to your MeghVault workspace.";

  return (
    <section
      className={styles.formPanel}
      data-radius-surface="card"
      data-glass-appearance="custom"
      aria-labelledby="auth-heading"
    >
      <header className={styles.formHeader}>
        <h1 id="auth-heading">{isCodeStep ? "Check your email" : heading}</h1>
        <p>
          {isCodeStep
            ? "Enter the 6-digit code to verify your email and continue."
            : "Enter your email to receive a one-time code."}
        </p>
      </header>

      <div className={styles.steps} role="group" aria-label="Authentication progress">
        <div className={`${styles.step} ${!isCodeStep ? styles.stepActive : styles.stepComplete}`}>
          <span className={styles.stepNumber}>1</span>
          <span>Your email</span>
        </div>
        <div className={`${styles.stepConnector} ${isCodeStep ? styles.stepConnectorComplete : ""}`} aria-hidden="true" />
        <div className={`${styles.step} ${isCodeStep ? styles.stepActive : ""}`}>
          <span className={styles.stepNumber}>2</span>
          <span>Verify email</span>
        </div>
      </div>

      {isCodeStep ? (
        <form className={`${styles.authForm} ${styles.verificationForm}`} onSubmit={verifyCode} noValidate>
          <p className={styles.verificationInfo}>
            We sent a 6-digit code to <strong>{email}</strong>
          </p>

          {otpStatus === "expired" ? (
            <p className={styles.otpExpired} role="alert">This code expired. Request a new one to continue.</p>
          ) : otpStatus === "sent" ? (
            <p className={styles.otpTimer} aria-live="polite">
              Code expires in <strong>{formatOtpTime(otpSecondsRemaining)}</strong>
            </p>
          ) : null}

          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="verificationCode">Verification code</label>
            <input
              className={styles.verificationInput}
              id="verificationCode"
              name="verificationCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="Enter 6-digit code"
              value={verificationCode}
              onChange={(event) => {
                const nextCode = event.target.value.replace(/\D/g, "").slice(0, 6);
                setVerificationCode(nextCode);
                setOtpError(
                  !otpTouched || nextCode.length === 0 || nextCode.length === 6
                    ? null
                    : "Enter all 6 digits to continue.",
                );
                setNotice(null);
              }}
              onBlur={() => {
                setOtpTouched(true);
                if (!isOtpValid) setOtpError("Enter the 6-digit verification code.");
              }}
              aria-invalid={Boolean(otpTouched && otpError)}
              aria-describedby={otpTouched && otpError ? "otp-error" : undefined}
              maxLength={6}
              required
            />
            {otpTouched && otpError ? <p className={styles.fieldError} id="otp-error">{otpError}</p> : null}
          </div>

          <div className={styles.verificationActions}>
            <button className={styles.inlineLink} type="button" onClick={resetCodeStep}>← Change email</button>
            <button className={styles.inlineLink} type="button" onClick={resendCode} disabled={isSubmitting || resendSecondsRemaining > 0 || (turnstileEnabled && !turnstileToken)}>
              {resendSecondsRemaining > 0 ? `Resend in ${formatOtpTime(resendSecondsRemaining)}` : "Resend code"}
            </button>
          </div>

          {otpStatus === "success" ? <p className={styles.successNotice} role="status">{successMessage}</p> : null}
          {notice ? <p className={`${styles.formNotice} ${notice.type === "error" ? styles.formNoticeError : ""}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</p> : null}

          <Button
            type="submit"
            loading={isSubmitting}
            loadingLabel="Verifying code"
            disabled={otpStatus !== "sent" || !isOtpValid || isSubmitting}
            icon={<ArrowRightIcon aria-hidden="true" />}
          >
            Verify &amp; Continue
          </Button>
        </form>
      ) : (
        <form className={styles.authForm} onSubmit={sendCode} noValidate>
          <div className={styles.fieldGroup}>
            <label className={styles.fieldLabel} htmlFor="email">Email address</label>
            <div className={styles.fieldControl}>
              <span className={styles.fieldIcon} aria-hidden="true"><MailIcon /></span>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                placeholder="Enter your email address"
                value={email}
                onChange={(event) => {
                  // eslint-disable-next-line no-control-regex -- reject control characters in user input
                  setEmail(event.target.value.normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, ""));
                  setEmailError(null);
                  setNotice(null);
                }}
                onBlur={() => {
                  setEmailTouched(true);
                  setEmailError(getEmailError(email));
                }}
                aria-invalid={Boolean(emailTouched && emailError)}
                aria-describedby={emailTouched && emailError ? "email-error" : undefined}
                maxLength={254}
                required
              />
            </div>
            {emailTouched && emailError ? <p className={styles.fieldError} id="email-error">{emailError}</p> : null}
          </div>

          {notice ? <p className={`${styles.formNotice} ${notice.type === "error" ? styles.formNoticeError : ""}`} role={notice.type === "error" ? "alert" : "status"}>{notice.text}</p> : null}

          <Button
            type="submit"
            loading={isSubmitting}
            loadingLabel="Sending verification code"
            disabled={!isEmailValid || isSubmitting || resendSecondsRemaining > 0 || (turnstileEnabled && !turnstileToken)}
            icon={<ArrowRightIcon aria-hidden="true" />}
          >
            {resendSecondsRemaining > 0
              ? `Try again in ${formatOtpTime(resendSecondsRemaining)}`
              : actionLabel}
          </Button>

        </form>
      )}

      {turnstileEnabled ? <TurnstileChallenge key={challengeVersion} onToken={setTurnstileToken} /> : null}
      {!isCodeStep ? <>
        <div className={styles.divider}><span>or continue with</span></div>
        <div className={styles.oauthList}>
          {providers.map(({ provider, label, icon: Icon }) => (
            <button
              className={`${styles.oauthButton} ${provider === "github" ? styles.githubOAuthButton : ""}`}
              type="button"
              key={provider}
              onClick={() => handleOAuth(provider)}
            >
              <Icon aria-hidden="true" data-provider-logo={provider === "github" ? "github" : undefined} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </> : null}

      <div className={styles.authBenefits} role="group" aria-label="MeghVault benefits">
        <div className={styles.authBenefit}><ShieldIcon aria-hidden="true" /><span>Secure &amp; Private</span></div>
        <div className={styles.authBenefit}><UploadIcon aria-hidden="true" /><span>Fast Upload</span></div>
        <div className={styles.authBenefit}><CloudIcon aria-hidden="true" /><span>Cloud Storage</span></div>
      </div>


      <p className={styles.legalCopy}>
        By continuing, you agree to our <a href="/terms">Terms of Service</a>. Learn how we collect, use, and protect your information in our{" "}
        <a href="/privacy">Privacy Policy</a>.
      </p>
    </section>
  );
}
