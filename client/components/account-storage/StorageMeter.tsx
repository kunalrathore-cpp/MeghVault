
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatFileSize } from "@/components/files/file-format";
import { formatStoragePercentage, storagePercentage, type StorageSummary } from "@/lib/storage";
import styles from "./StorageMeter.module.css";

type StorageMeterProps = {
  storage?: StorageSummary;
  className?: string;
  collapsed?: boolean;
};

type PopoverPosition = { top: number; left: number };

function formatRingValue(bytes: string | undefined) {
  const [value, unit = ""] = formatFileSize(bytes ?? "0").split(" ");
  return { value, unit };
}

export function StorageMeter({ storage, className = "", collapsed = false }: StorageMeterProps) {
  const percent = storagePercentage(storage);
  const level = percent >= 90 ? "danger" : percent >= 75 ? "warning" : "normal";
  const detailsId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerTypeRef = useRef<string | null>(null);
  const keyboardFocusedRef = useRef(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [popoverPosition, setPopoverPosition] = useState<PopoverPosition>({ top: 12, left: 98 });
  const ringValue = formatRingValue(storage?.usedInBytes);
  const circumference = 2 * Math.PI * 22;
  const progressOffset = circumference * (1 - percent / 100);

  function updatePopoverPosition() {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === "undefined") return;

    const rect = trigger.getBoundingClientRect();
    const popoverWidth = Math.min(280, Math.max(220, window.innerWidth - 24));
    const maxLeft = Math.max(12, window.innerWidth - popoverWidth - 12);
    const maxTop = Math.max(12, window.innerHeight - 200);
    setPopoverPosition({
      left: Math.min(Math.max(rect.right + 12, 12), maxLeft),
      top: Math.min(Math.max(rect.top + rect.height / 2 - 96, 12), maxTop),
    });
  }

  function openDetails() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    updatePopoverPosition();
    setDetailsOpen(true);
  }

  function closeDetails() {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
    setDetailsOpen(false);
  }

  function scheduleClose() {
    if (keyboardFocusedRef.current) return;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setDetailsOpen(false);
      closeTimerRef.current = null;
    }, 180);
  }

  useEffect(() => {
    if (!collapsed || !detailsOpen) return;

    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target) || detailsRef.current?.contains(target)) return;
      closeDetails();
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeDetails();
      }
    };
    const reposition = () => updatePopoverPosition();

    document.addEventListener("pointerdown", handleOutsidePointerDown);
    document.addEventListener("keydown", handleEscape);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("pointerdown", handleOutsidePointerDown);
      document.removeEventListener("keydown", handleEscape);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [collapsed, detailsOpen]);

  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  if (collapsed) {
    const accessibleName = storage
      ? `Storage: ${formatFileSize(storage.usedInBytes)} used, ${formatStoragePercentage(percent)} of ${formatFileSize(storage.maximumInBytes)}. Hover or focus for details.`
      : "Storage details are loading";

    return (
      <section className={styles.railCard} aria-label="Account storage">
        <button
          ref={triggerRef}
          className={styles.ringButton}
          type="button"
          aria-label={accessibleName}
          aria-describedby={detailsOpen ? detailsId : undefined}
          aria-expanded={detailsOpen}
          onPointerDown={(event) => { pointerTypeRef.current = event.pointerType; }}
          onPointerEnter={(event) => { if (event.pointerType === "mouse") openDetails(); }}
          onPointerLeave={(event) => { if (event.pointerType === "mouse") scheduleClose(); }}
          onFocus={(event) => {
            if (event.currentTarget.matches(":focus-visible")) {
              keyboardFocusedRef.current = true;
              openDetails();
            }
          }}
          onBlur={() => {
            keyboardFocusedRef.current = false;
            scheduleClose();
          }}
          onClick={(event) => {
            if (pointerTypeRef.current === "touch" || event.detail === 0) {
              if (detailsOpen) closeDetails();
              else openDetails();
            }
          }}
        >
          <svg className={styles.progressRing} viewBox="0 0 56 56" aria-hidden="true">
            <circle className={styles.ringTrack} cx="28" cy="28" r="22" />
            <circle
              className={styles.ringProgress}
              cx="28"
              cy="28"
              r="22"
              strokeDasharray={circumference}
              strokeDashoffset={progressOffset}
              data-level={level}
            />
          </svg>
          <span className={styles.ringValue} aria-hidden="true">
            <strong>{ringValue.value}</strong>
            <small>{ringValue.unit}</small>
          </span>
        </button>
        {detailsOpen && typeof document !== "undefined" ? createPortal(
          <div
            ref={detailsRef}
            id={detailsId}
            className={styles.detailsPopover}
            role="tooltip"
            style={{ top: popoverPosition.top, left: popoverPosition.left }}
            onPointerEnter={() => {
              if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
              closeTimerRef.current = null;
            }}
            onPointerLeave={scheduleClose}
          >
            <div className={styles.popoverHeader}>
              <strong>Storage</strong>
              <span data-level={level}>{storage ? `${formatStoragePercentage(percent)} used` : "Loading"}</span>
            </div>
            <div className={styles.track} role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={storage ? percent : undefined} aria-valuetext={storage ? `${formatFileSize(storage.usedInBytes)} used` : "Loading storage"}>
              <span style={{ width: `${percent}%` }} data-level={level} />
            </div>
            <div className={styles.popoverMetrics}>
              <div className={styles.popoverMetric}><strong>{storage ? formatFileSize(storage.usedInBytes) : "—"}</strong><span>Used</span></div>
              <div className={styles.popoverMetric}><strong>{storage ? formatFileSize(storage.availableInBytes) : "—"}</strong><span>Available</span></div>
              <div className={styles.popoverMetric}><strong>{storage ? formatFileSize(storage.maximumInBytes) : "—"}</strong><span>Total</span></div>
            </div>
          </div>,
          document.body,
        ) : null}
      </section>
    );
  }

  return (
    <section className={`${styles.card} ${className}`} data-radius-surface="card" aria-label="Account storage">
      <div className={styles.fullDetails}>
        <div className={styles.header}><span>Storage</span><strong data-level={level}>{storage ? `${formatStoragePercentage(percent)} used` : "—"}</strong></div>
        <div className={styles.track} role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={storage ? percent : undefined} aria-valuetext={storage ? `${formatFileSize(storage.usedInBytes)} used, ${formatFileSize(storage.availableInBytes)} available` : "Loading storage"}>
          <span style={{ width: `${percent}%` }} data-level={level} />
        </div>
        <div className={styles.metrics} role="group" aria-label={storage ? `Total storage ${formatFileSize(storage.maximumInBytes)}, used ${formatFileSize(storage.usedInBytes)}, available ${formatFileSize(storage.availableInBytes)}` : "Storage amounts loading"}>
          <div className={styles.metric}><strong>{storage ? formatFileSize(storage.usedInBytes) : "—"}</strong><span>Used</span></div>
          <div className={styles.metric}><strong>{storage ? formatFileSize(storage.availableInBytes) : "—"}</strong><span>Available</span></div>
          <div className={styles.metric}><strong>{storage ? formatFileSize(storage.maximumInBytes) : "—"}</strong><span>Total</span></div>
        </div>
      </div>
      <div className={styles.compactDetails}>
        <div className={styles.header}><span>Storage</span><strong data-level={level}>{storage ? `${formatStoragePercentage(percent)} used` : "—"}</strong></div>
        <div className={styles.compactMetrics}>
          <div className={styles.compactMetric}><strong>{storage ? formatFileSize(storage.usedInBytes) : "—"}</strong><span>Used</span></div>
          <div className={styles.compactMetric}><strong>{storage ? formatFileSize(storage.maximumInBytes) : "—"}</strong><span>Total</span></div>
        </div>
        <div className={styles.track} role="progressbar" aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={storage ? percent : undefined} aria-valuetext={storage ? `${formatFileSize(storage.usedInBytes)} used` : "Loading storage"}>
          <span style={{ width: `${percent}%` }} data-level={level} />
        </div>
      </div>
      {storage && percent >= 100 ? <small>Storage full. Free up space to upload.</small> : null}
    </section>
  );
}
