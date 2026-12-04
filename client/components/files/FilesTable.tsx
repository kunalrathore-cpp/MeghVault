import { useEffect, useRef } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Share2 } from "lucide-react";
import { FileIcon } from "react-file-icon";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import type { FilesActions, VaultFile } from "./files.types";
import type { ItemAction } from "./CardActions";
import { CardActions } from "./CardActions";
import { SourceBadge } from "./SourceBadge";
import { formatFileSize, formatModifiedAt } from "./file-format";
import styles from "./MyFiles.module.css";

export type FileSort = { field: "name" | "modifiedAt"; direction: "asc" | "desc" };
type FilesTableProps = Pick<FilesActions, "onFileAction"> & {
  files: readonly VaultFile[];
  caption?: string;
  modifiedLabel?: string;
  selectedIds?: ReadonlySet<string>;
  onToggle?: (id: string) => void;
  onToggleAll?: () => void;
  sort?: FileSort;
  onSort?: (field: FileSort["field"]) => void;
  starredIds?: ReadonlySet<string>;
  onFileOpen?: (file: VaultFile) => void;
};

const emptySelection: ReadonlySet<string> = new Set();
const emptyStarred: ReadonlySet<string> = new Set();

export function FilesTable({
  files,
  caption = "Files in this folder",
  modifiedLabel = "Modified",
  selectedIds = emptySelection,
  onToggle,
  onToggleAll,
  sort,
  onSort,
  onFileAction,
  starredIds = emptyStarred,
  onFileOpen,
}: FilesTableProps) {
  const selectable = Boolean(onToggle && onToggleAll);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const selectedCount = files.filter((file) => selectedIds.has(file.id)).length;
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedCount > 0 && selectedCount < files.length;
  }, [selectedCount, files.length]);

  function renderSortIcon(field: FileSort["field"]) {
    const Icon = sort?.field !== field ? ArrowUpDown : sort?.direction === "asc" ? ArrowUp : ArrowDown;
    return <Icon aria-hidden="true" />;
  }

  function runItemAction(action: ItemAction, file: VaultFile) {
    onFileAction?.(action, file);
  }

  return <div className={styles.tableScroll} data-radius-surface="card" data-glass-hover="none"><table className={styles.table}>
    <caption className={styles.srOnly}>{caption}</caption>
    <thead><tr>
      {selectable ? <th className={styles.checkboxCell} scope="col"><input ref={selectAllRef} type="checkbox" aria-label="Select all visible files" checked={files.length > 0 && selectedCount === files.length} disabled={!files.length} onChange={onToggleAll} /></th> : null}
      <th scope="col" aria-sort={sort?.field === "name" ? sort?.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" disabled={!onSort} onClick={() => onSort?.("name")}>Name {renderSortIcon("name")}</button></th>
      <th scope="col">Source</th>
      <th scope="col" aria-sort={sort?.field === "modifiedAt" ? sort?.direction === "asc" ? "ascending" : "descending" : "none"}><button type="button" disabled={!onSort} onClick={() => onSort?.("modifiedAt")}>{modifiedLabel} {renderSortIcon("modifiedAt")}</button></th>
      <th scope="col">Size</th><th scope="col" className={styles.actionsHeading}>Actions</th>
    </tr></thead>
    <tbody>{files.map((file) => {
      const activityAt = file.lastActivityAt ?? file.modifiedAt;
      return <tr key={file.id} className={selectedIds.has(file.id) ? styles.selectedRow : ""}>
        {selectable ? <td className={styles.checkboxCell}><input type="checkbox" aria-label={"Select " + file.name} checked={selectedIds.has(file.id)} onChange={() => onToggle?.(file.id)} /></td> : null}
        <td><div className={styles.fileName}>
          <span className={styles.fileGlyph} aria-hidden="true"><FileIcon {...getFileTypeIcon(file.name)} /></span>
          {onFileOpen
            ? <button className={styles.fileNameButton} type="button" onClick={() => onFileOpen(file)}>{file.name}</button>
            : <span>{file.name}</span>}
        </div></td>
        <td><SourceBadge source={file.source} /></td>
        <td><time dateTime={activityAt || undefined}>{formatModifiedAt(activityAt)}</time></td>
        <td>{file.sizeBytes === undefined ? "—" : formatFileSize(file.sizeBytes)}</td>
        <td><div className={styles.rowActions}>
          <button type="button" aria-label={"Download " + file.name} disabled={!onFileAction} onClick={() => runItemAction("download", file)}><Download /></button>
          <button type="button" aria-label={"Share " + file.name} disabled={!onFileAction} onClick={() => runItemAction("share", file)}><Share2 /></button>
          {onFileAction
            ? <CardActions
                item={file}
                source={file.source}
                isStarred={starredIds.has(file.id)}
                showSource={false}
                showStar={false}
                presentation="inline"
                onAction={(action, item) => runItemAction(action, item as VaultFile)}
              />
            : null}
        </div></td>
      </tr>;
    })}</tbody>
  </table></div>;
}




