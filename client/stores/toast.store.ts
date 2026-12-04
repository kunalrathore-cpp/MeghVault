import { create } from "zustand";

export type ToastType = "success" | "error" | "info" | "warning";

export type ToastInput = {
  message?: string;
  text?: string;
  title?: string;
  type?: ToastType;
  duration?: number;
};

export type ToastMessage = string | ToastInput;

export type ToastRecord = {
  id: string;
  message: string;
  title?: string;
  type: ToastType;
  duration: number;
};

type ToastStore = {
  toasts: ToastRecord[];
  addToast: (input: ToastMessage, type?: ToastType, duration?: number) => string;
  removeToast: (id: string) => void;
  clearToasts: () => void;
  showSuccess: (input: ToastMessage) => string;
  showError: (input: ToastMessage) => string;
  showInfo: (input: ToastMessage) => string;
  showWarning: (input: ToastMessage) => string;
  flashToast: (input: ToastMessage, type?: ToastType, duration?: number) => void;
};

export const TOAST_FLASH_STORAGE_KEY = "meghvault_flash_toast";
const DEFAULT_DURATION = 6_000;
const MAX_VISIBLE_TOASTS = 5;

let toastSequence = 0;
const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

function normalizeToast(input: ToastMessage, type: ToastType, duration: number): Omit<ToastRecord, "id"> {
  const options = typeof input === "string" ? { message: input } : input;
  const message = (options.message ?? options.text ?? "").trim().slice(0, 600);
  const title = options.title?.trim().slice(0, 100);
  const requestedDuration = options.duration ?? duration;

  return {
    message,
    ...(title ? { title } : {}),
    type: options.type ?? type,
    duration: Number.isFinite(requestedDuration) ? Math.max(0, requestedDuration) : duration,
  };
}

function clearToastTimer(id: string) {
  const timer = toastTimers.get(id);
  if (timer !== undefined) clearTimeout(timer);
  toastTimers.delete(id);
}

export const useToastStore = create<ToastStore>((set, get) => {
  const removeToast = (id: string) => {
    clearToastTimer(id);
    set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) }));
  };

  const addToast: ToastStore["addToast"] = (input, type = "info", duration = DEFAULT_DURATION) => {
    const normalized = normalizeToast(input, type, duration);
    if (!normalized.message) return "";

    const id = `toast-${Date.now()}-${++toastSequence}`;
    const record: ToastRecord = { id, ...normalized };
    const current = get().toasts;
    const next = [...current, record];
    const removed = next.length > MAX_VISIBLE_TOASTS ? next.slice(0, next.length - MAX_VISIBLE_TOASTS) : [];
    removed.forEach((toast) => clearToastTimer(toast.id));
    set({ toasts: next.slice(-MAX_VISIBLE_TOASTS) });

    if (record.duration > 0) {
      toastTimers.set(id, setTimeout(() => removeToast(id), record.duration));
    }

    return id;
  };

  const showWithType = (input: ToastMessage, type: ToastType, duration = DEFAULT_DURATION) => {
    if (typeof input === "string") return addToast(input, type, duration);
    return addToast({ ...input, type: input.type ?? type, duration: input.duration ?? duration }, type, duration);
  };

  const flashToast: ToastStore["flashToast"] = (input, type = "success", duration = 6_000) => {
    if (typeof window === "undefined") return;
    const normalized = normalizeToast(input, type, duration);
    if (!normalized.message) return;

    try {
      window.sessionStorage.setItem(TOAST_FLASH_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Storage can be unavailable in private browsing or restricted contexts.
    }
  };

  return {
    toasts: [],
    addToast,
    removeToast,
    clearToasts: () => {
      get().toasts.forEach((toast) => clearToastTimer(toast.id));
      set({ toasts: [] });
    },
    showSuccess: (input) => showWithType(input, "success"),
    showError: (input) => showWithType(input, "error", 4_500),
    showInfo: (input) => showWithType(input, "info"),
    showWarning: (input) => showWithType(input, "warning", 4_500),
    flashToast,
  };
});
