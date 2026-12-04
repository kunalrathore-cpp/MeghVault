
import { useState, type DragEvent as ReactDragEvent } from "react";
import { MoreVertical } from "lucide-react";
import { ColorfulFolderIcon } from "./ColorfulFolderIcon";
import { CardActions, type ItemAction } from "./CardActions";
import type { ByteSize, DirectoryItem, FolderSource } from "./files.types";
import type { FolderColor } from "@/lib/folders/folder-color";
import { SourceBadge } from "./SourceBadge";
import { formatFileSize, formatModifiedAt } from "./file-format";
import { hasDriveItemTransfer, isExternalFilesTransfer, readDriveDragItems, signalExternalDropHandled, writeDriveDragItems, type DriveDragItem } from "./drag-and-drop";
import styles from "./MyFiles.module.css";

export type FolderCardItem = {
  id: string;
  name: string;
  itemCount?: number;
  sizeBytes?: ByteSize;
  color: FolderColor;
  source: FolderSource;
  modifiedAt: string;
};

export function FolderCard<T extends FolderCardItem>({
  folder, onOpen, onFolderMore, selected, onSelect, isStarred, onAction, dragSelection, onDropItems, onExternalDrop,
}: {
  folder: T;
  onOpen?: (folder: T) => void;
  onFolderMore?: (folder: T) => void;
  selected?: boolean;
  onSelect?: (folder: T) => void;
  isStarred?: boolean;
  onAction?: (action: ItemAction, folder: T) => void;
  dragSelection?: readonly DirectoryItem[];
  onDropItems?: (items: readonly DriveDragItem[], target: T) => void;
  onExternalDrop?: (transfer: DataTransfer, targetId: string | null) => void;
}) {
  const [isDropTarget, setIsDropTarget] = useState(false);
  const contents = <>
    <ColorfulFolderIcon color={folder.color} size={50} />
    <span className={styles.folderCopy}>
      <strong title={folder.name}>{folder.name}</strong>
      <span>{folder.itemCount === undefined ? "Folder" : folder.itemCount + " " + (folder.itemCount === 1 ? "item" : "items")}{folder.sizeBytes !== undefined ? " · " + formatFileSize(folder.sizeBytes) : ""}</span>
      <time dateTime={folder.modifiedAt || undefined}>{formatModifiedAt(folder.modifiedAt)}</time>
    </span>
  </>;

  const handleDragOver = (event: ReactDragEvent<HTMLElement>) => {
    if (hasDriveItemTransfer(event.dataTransfer)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setIsDropTarget(true);
    } else if (isExternalFilesTransfer(event.dataTransfer) && onExternalDrop) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setIsDropTarget(true);
    }
  };
  const handleDrop = (event: ReactDragEvent<HTMLElement>) => {
    if (hasDriveItemTransfer(event.dataTransfer)) {
      event.preventDefault();
      event.stopPropagation();
      const dragged = readDriveDragItems(event.dataTransfer);
      if (dragged?.length) onDropItems?.(dragged, folder);
      setIsDropTarget(false);
      return;
    }
    if (isExternalFilesTransfer(event.dataTransfer) && onExternalDrop) {
      event.preventDefault();
      event.stopPropagation();
      setIsDropTarget(false);
      signalExternalDropHandled();
      onExternalDrop(event.dataTransfer, folder.id);
    }
  };
  const dragItems = selected && dragSelection?.length ? dragSelection : [{ id: folder.id, name: folder.name, kind: "folder" as const }];
  const cardClass = styles.folderCard + (selected ? " " + styles.selectedCard : "") + (isDropTarget ? " " + styles.dropTarget : "");

  return <article className={cardClass} data-radius-surface="card"
    onDragEnter={(event) => {
      if (hasDriveItemTransfer(event.dataTransfer) || (isExternalFilesTransfer(event.dataTransfer) && onExternalDrop)) setIsDropTarget(true);
    }}
    onDragOver={handleDragOver}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDropTarget(false); }}
    onDrop={handleDrop}>
    {onSelect ? <label className={styles.cardCheck}><input type="checkbox" checked={Boolean(selected)} onChange={() => onSelect(folder)} aria-label={"Select folder " + folder.name} /></label> : null}
    {onOpen ? <button className={styles.folderOpen} type="button" draggable={Boolean(onAction)}
      onDragStart={(event) => {
        if (!onAction) { event.preventDefault(); return; }
        event.currentTarget.closest("." + styles.folderCard)?.setAttribute("data-dragging", "true");
        writeDriveDragItems(event.dataTransfer, dragItems.map(({ id, name, kind }) => ({ id, name, kind })));
      }}
      onDragEnd={(event) => { event.currentTarget.closest("." + styles.folderCard)?.removeAttribute("data-dragging"); setIsDropTarget(false); }}
      onClick={() => onOpen(folder)} aria-label={"Open " + folder.name}>{contents}</button> : <div className={styles.folderOpen}>{contents}</div>}
    {onAction ? <CardActions item={{ id: folder.id, name: folder.name, kind: "folder" }} source={folder.source} isStarred={Boolean(isStarred)} onAction={(action) => onAction(action, folder)} /> :
      <div className={styles.cardTools}>
        <span className={styles.cardSource} role="img" aria-label={folder.source + " source"}><SourceBadge source={folder.source} compact /></span>
        <button className={styles.cardTool} type="button" disabled={!onFolderMore} onClick={() => onFolderMore?.(folder)} aria-label={"More options for " + folder.name}><MoreVertical aria-hidden="true" /></button>
      </div>}
  </article>;
}



