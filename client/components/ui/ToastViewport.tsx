
import { useEffect, type CSSProperties } from "react";
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from "lucide-react";
import {
  TOAST_FLASH_STORAGE_KEY,
  useToastStore,
  type ToastType,
} from "@/stores/toast.store";
import styles from "./ToastViewport.module.css";

const toastIcons = {
  success: CircleCheck,
  error: CircleAlert,
  info: Info,
  warning: TriangleAlert,
} satisfies Record<ToastType, typeof CircleCheck>;

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);
  const removeToast = useToastStore((state) => state.removeToast);

  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(TOAST_FLASH_STORAGE_KEY);
      if (!saved) return;
      window.sessionStorage.removeItem(TOAST_FLASH_STORAGE_KEY);

      const payload: unknown = JSON.parse(saved);
      if (typeof payload !== "object" || payload === null || !("message" in payload) || typeof payload.message !== "string") return;

      useToastStore.getState().addToast({
        message: payload.message,
        title: "title" in payload && typeof payload.title === "string" ? payload.title : undefined,
        type: "type" in payload && isToastType(payload.type) ? payload.type : "success",
        duration: "duration" in payload && typeof payload.duration === "number" ? payload.duration : 6_000,
      });
    } catch {
      // Ignore malformed flash messages and storage restrictions.
    }
  }, []);

  return (
    <div className={styles.viewport} role="region" aria-label="Status messages">
      {toasts.map((toast) => {
        const Icon = toastIcons[toast.type];
        const style = { "--toast-duration": `${toast.duration}ms` } as CSSProperties;

        return (
          <article
            key={toast.id}
            className={styles.toast}
            data-type={toast.type}
            data-radius-surface="panel"
            data-glass-appearance="custom"
            style={style}
            data-overlay-surface=""
            role={toast.type === "error" ? "alert" : "status"}
            aria-live={toast.type === "error" ? "assertive" : "polite"}
          >
            <span className={styles.icon} aria-hidden="true"><Icon /></span>
            <div className={styles.copy}>
              {toast.title ? <strong className={styles.title}>{toast.title}</strong> : null}
              <p className={styles.message}>{toast.message}</p>
            </div>
            <button className={styles.dismiss} type="button" aria-label="Dismiss message" onClick={() => removeToast(toast.id)}>
              <X aria-hidden="true" />
            </button>
            {toast.duration > 0 ? <span className={styles.timer} aria-hidden="true" /> : null}
          </article>
        );
      })}
    </div>
  );
}

function isToastType(value: unknown): value is ToastType {
  return value === "success" || value === "error" || value === "info" || value === "warning";
}
