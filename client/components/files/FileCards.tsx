
import { useState } from "react";
import { FileIcon } from "react-file-icon";
import { UploadCloud } from "lucide-react";
import { getApiBaseUrl } from "@/lib/auth/config";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import type { DirectoryItem, FilesActions, ListingView, VaultFile } from "./files.types";
import type { ItemAction } from "./CardActions";
import { CardActions } from "./CardActions";
import { isExternalFilesTransfer, signalExternalDropHandled, writeDriveDragItems } from "./drag-and-drop";
import { formatFileSize, formatModifiedAt } from "./file-format";
import styles from "./MyFiles.module.css";

type FileCardsProps = {
  files: readonly VaultFile[];
  viewMode?: ListingView;
  parentId?: string | null;
  dragSelection?: readonly DirectoryItem[];
  onUpload?: FilesActions["onUpload"];
  onExternalDrop?: (transfer: DataTransfer, targetId: string | null) => void;
  onOpen?: (file: VaultFile) => void;
  onSelect?: (file: VaultFile) => void;
  selectedIds?: ReadonlySet<string>;
  starredIds?: ReadonlySet<string>;
  onAction?: (action: ItemAction, file: VaultFile) => void;
};

const imageExtensions = new Set(["png", "jpg", "jpeg", "gif", "webp"]);
const apiBaseUrl = getApiBaseUrl();

function extensionOf(filename: string) {
  const extension = filename.split(".").pop();
  return extension && extension !== filename ? extension.toLowerCase() : "file";
}

function FilePreview({ file, showImage }: { file: VaultFile; showImage: boolean }) {
  const extension = extensionOf(file.name);
  const canPreview = showImage && imageExtensions.has(extension) && Boolean(apiBaseUrl);
  // Stable authenticated URL lets the browser revalidate the small thumbnail
  // across full refreshes without rotating signed original-file URLs.
  const previewUrl = canPreview ? `${apiBaseUrl}/file/${encodeURIComponent(file.id)}/thumbnail` : "";
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageFailed = failedUrl === previewUrl;
  if (canPreview && previewUrl && !imageFailed) {
    return <div className={styles.filePreview}>

      <img src={previewUrl} alt="" loading="lazy" decoding="async" crossOrigin="use-credentials" onError={() => setFailedUrl(previewUrl)} />
    </div>;
  }
  return <div className={styles.filePreview + " " + styles.filePreviewFallback}>
    <span className={styles.filePreviewIcon} aria-hidden="true"><FileIcon {...getFileTypeIcon(file.name)} /></span>
  </div>;
}

function UploadDropCard({ onUpload, parentId, onExternalDrop }: {
  onUpload: NonNullable<FilesActions["onUpload"]>;
  parentId: string | null;
  onExternalDrop?: (transfer: DataTransfer, targetId: string | null) => void;
}) {
  const [isDragging, setIsDragging] = useState(false);
  return <label className={styles.uploadDropCard + (isDragging ? " " + styles.uploadDropActive : "")}
    onDragEnter={(event) => {
      if (!isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      setIsDragging(true);
    }}
    onDragOver={(event) => {
      if (!isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
    }}
    onDragLeave={(event) => {
      if (!isExternalFilesTransfer(event.dataTransfer)) return;
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
    }}
    onDrop={(event) => {
      if (!isExternalFilesTransfer(event.dataTransfer)) return;
      event.preventDefault();
      event.stopPropagation();
      setIsDragging(false);
      signalExternalDropHandled();
      if (onExternalDrop) onExternalDrop(event.dataTransfer, parentId);
      else if (event.dataTransfer.files.length) onUpload(event.dataTransfer.files);
    }}>
    <input className={styles.uploadDropInput} type="file" multiple onChange={(event) => {
      if (event.currentTarget.files?.length) onUpload(event.currentTarget.files);
      event.currentTarget.value = "";
    }} />
    <span className={styles.uploadDropIcon}><UploadCloud aria-hidden="true" /></span>
    <strong>Drag &amp; drop files here</strong><span>or click to upload</span>
  </label>;
}

export function FileCards({ files, onUpload, onExternalDrop, parentId = null, dragSelection, onOpen, onSelect, selectedIds, starredIds, onAction, viewMode = "grid" }: FileCardsProps) {
  return <div className={[styles.fileGrid, viewMode === "list" && styles.fileList].filter(Boolean).join(" ")} aria-label="Files">
    {onUpload ? <UploadDropCard onUpload={onUpload} parentId={parentId} onExternalDrop={onExternalDrop} /> : null}
    {files.map((file) => {
      const extension = extensionOf(file.name);
      const dragItems = selectedIds?.has(file.id) && dragSelection?.length ? dragSelection : [file];
      return <article className={styles.fileCard + (selectedIds?.has(file.id) ? " " + styles.selectedCard : "")} key={file.id} data-radius-surface="card">
        {onSelect ? <label className={styles.cardCheck}><input type="checkbox" checked={Boolean(selectedIds?.has(file.id))} onChange={() => onSelect(file)} aria-label={"Select file " + file.name} /></label> : null}

        {onAction ? <CardActions item={file} source={file.source} isStarred={Boolean(starredIds?.has(file.id))} onAction={(action) => onAction(action, file)} /> : null}
        <button type="button" className={styles.fileOpen} disabled={!onOpen} draggable={Boolean(onAction)}
          onDragStart={(event) => {
            if (!onAction) { event.preventDefault(); return; }
            event.currentTarget.closest("." + styles.fileCard)?.setAttribute("data-dragging", "true");
            writeDriveDragItems(event.dataTransfer, dragItems.map(({ id, name, kind }) => ({ id, name, kind })));
          }}
          onDragEnd={(event) => event.currentTarget.closest("." + styles.fileCard)?.removeAttribute("data-dragging")}
          onClick={() => onOpen?.(file)} aria-label={"Preview " + file.name}>
          <FilePreview file={file} showImage={viewMode === "grid"} />
          <span className={styles.fileCardCopy}>
            <strong className={styles.fileCardName} title={file.name}>{file.name}</strong>
            <span className={styles.fileCardMeta}>{extension === "file" ? "File" : extension.toUpperCase() + " file"}{file.sizeBytes !== undefined ? " · " + formatFileSize(file.sizeBytes) : ""}</span>
            <time dateTime={file.modifiedAt || undefined}>{formatModifiedAt(file.modifiedAt)}</time>
          </span>
        </button>
      </article>;
    })}
  </div>;
}




