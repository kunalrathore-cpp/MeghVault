
import { formatFileSize } from "./file-format";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  CloudUpload,
  FileUp,
  LoaderCircle,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useUploadManager, type UploadItem } from "./UploadProvider";
import { SourceBadge } from "./SourceBadge";
import styles from "./UploadTray.module.css";

function formatBytes(bytes: number) {
  return formatFileSize(bytes);
}

function itemStatus(item: UploadItem) {
  if (item.status === "completed") return item.kind === "upload" ? "Complete" : item.statusText ?? "Complete";
  if (item.status === "error") return item.error ?? "Upload failed";
  if (item.status === "pending") return item.kind === "upload" ? "Waiting in queue" : "Waiting to import";
  if (item.kind === "google-drive-import") return item.statusText ?? "Importing from Google Drive";
  if (item.kind === "google-photos-import") return item.statusText ?? "Importing from Google Photos";
  if (item.kind === "github-import") return item.statusText ?? "Importing from GitHub";
  return `${formatBytes(item.loadedBytes)} of ${formatBytes(item.size)}`;
}

function isCloudImport(item: UploadItem): item is Extract<UploadItem, { kind: "google-drive-import" | "google-photos-import" | "github-import" }> {
  return item.kind === "google-drive-import" || item.kind === "google-photos-import" || item.kind === "github-import";
}

function cloudSource(item: Extract<UploadItem, { kind: "google-drive-import" | "google-photos-import" | "github-import" }>) {
  if (item.kind === "google-drive-import") return "google-drive" as const;
  if (item.kind === "google-photos-import") return "google-photos" as const;
  return "github" as const;
}

export function UploadTray() {
  const {
    uploads,
    isTrayOpen,
    setIsTrayOpen,
    cancelUpload,
    cancelAll,
    retryUpload,
    clearCompleted,
    dismissTray,
  } = useUploadManager();

  if (!uploads.length) return null;

  const activeCount = uploads.filter((item) => item.status === "pending" || item.status === "uploading").length;
  const completedCount = uploads.filter((item) => item.status === "completed").length;
  const errorCount = uploads.filter((item) => item.status === "error").length;
  const totalBytes = uploads.reduce((sum, item) => sum + Math.max(item.size, 1), 0);
  const completedBytes = uploads.reduce((sum, item) => sum + Math.max(item.size, 1) * (item.progress / 100), 0);
  const overallProgress = Math.round((completedBytes / totalBytes) * 100);

  const title = activeCount > 0
    ? `Working on ${activeCount} item${activeCount === 1 ? "" : "s"} · ${overallProgress}%`
    : errorCount > 0 && completedCount > 0
      ? `${completedCount} completed · ${errorCount} failed`
      : errorCount > 0
        ? `${errorCount} upload${errorCount === 1 ? "" : "s"} failed`
        : `${completedCount} upload${completedCount === 1 ? "" : "s"} complete`;

  return (
    <aside className={styles.tray} data-radius-surface="panel" data-glass-appearance="custom" aria-label="Upload manager">
      <div
        className={styles.header}
        role="button"
        tabIndex={0}
        aria-expanded={isTrayOpen}
        onClick={() => setIsTrayOpen((open) => !open)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setIsTrayOpen((open) => !open);
          }
        }}
      >
        <div className={styles.title}>
          {activeCount > 0 ? <LoaderCircle className={styles.spinner} aria-hidden="true" />
            : errorCount > 0 ? <AlertTriangle className={styles.errorIcon} aria-hidden="true" />
              : <CheckCircle2 className={styles.successIcon} aria-hidden="true" />}
          <span title={title}>{title}</span>
        </div>
        <div className={styles.controls} onClick={(event) => event.stopPropagation()}>
          {activeCount > 0 ? <button className={`${styles.iconButton} ${styles.cancelAll}`} type="button" onClick={cancelAll} title="Cancel all uploads" aria-label="Cancel all uploads"><Ban /></button> : null}
          {completedCount > 0 ? <button className={styles.iconButton} type="button" onClick={clearCompleted} title="Clear completed uploads" aria-label="Clear completed uploads"><Trash2 /></button> : null}
          <button className={styles.iconButton} type="button" onClick={() => setIsTrayOpen((open) => !open)} title={isTrayOpen ? "Collapse" : "Show details"} aria-label={isTrayOpen ? "Collapse upload details" : "Show upload details"}>{isTrayOpen ? <ChevronDown /> : <ChevronUp />}</button>
          <button className={styles.iconButton} type="button" onClick={dismissTray} title="Close upload manager" aria-label="Close upload manager"><X /></button>
        </div>
      </div>

      <div className={styles.overallTrack} aria-hidden="true">
        <span className={errorCount > 0 && activeCount === 0 ? styles.overallError : activeCount === 0 ? styles.overallComplete : ""} style={{ width: `${overallProgress}%` }} />
      </div>

      {isTrayOpen ? <div className={styles.list}>
        {uploads.map((item) => {
          const isActive = item.status === "uploading" || item.status === "pending";
          return <article className={styles.item} key={item.id}>
            <div className={styles.itemHeader}>
              <span className={styles.fileIcon}>{isCloudImport(item) ? <SourceBadge source={cloudSource(item)} compact /> : <FileUp aria-hidden="true" />}</span>
              <div className={styles.itemIdentity}>
                <strong title={item.name}>{item.name}</strong>
                <span>{formatBytes(item.size)}</span>
              </div>
              <div className={styles.itemActions}>
                {item.status === "completed" ? <CheckCircle2 className={styles.successIcon} aria-label="Upload complete" /> : null}
                {item.status === "error" ? <button className={styles.iconButton} type="button" onClick={() => retryUpload(item.id)} title="Retry upload" aria-label={`Retry ${item.name}`}><RotateCcw /></button> : null}
                {isActive || item.status === "error" ? <button className={styles.iconButton} type="button" onClick={() => cancelUpload(item.id)} title={isActive ? "Cancel upload" : "Dismiss failed upload"} aria-label={`${isActive ? "Cancel" : "Dismiss"} ${item.name}`}><X /></button> : null}
              </div>
            </div>
            <div className={styles.itemTrack} aria-label={`${item.name}: ${item.progress}%`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progress}>
              <span className={item.status === "error" ? styles.itemError : item.status === "completed" ? styles.itemComplete : ""} style={{ width: `${item.status === "error" ? 100 : item.progress}%` }} />
            </div>
            {isCloudImport(item) && item.liveDetails ? <div className={styles.liveDetails}>
              <span title={item.liveDetails.folderPath ?? item.liveDetails.currentFolder ?? undefined}>
                {item.liveDetails.activeFile?.name
                  ? "Importing " + item.liveDetails.activeFile.name
                  : item.liveDetails.currentFolder
                    ? "Scanning " + item.liveDetails.currentFolder
                    : item.kind === "google-drive-import"
                      ? "Reading Google Drive"
                      : item.kind === "google-photos-import"
                        ? "Reading Google Photos"
                        : "Reading GitHub repository"}
              </span>
              {typeof item.liveDetails.total === "number" ? <span>{item.liveDetails.completed ?? 0} / {item.liveDetails.total} files</span> : null}
            </div> : null}
            <div className={styles.meta}>
              <span className={styles.status}>{item.status === "pending" ? <Clock3 aria-hidden="true" /> : item.status === "uploading" ? <CloudUpload aria-hidden="true" /> : null}{itemStatus(item)}</span>
              <strong>{item.progress}%</strong>
            </div>
          </article>;
        })}
      </div> : null}
    </aside>
  );
}
