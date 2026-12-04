import { FolderCard } from "./FolderCard";
import type { FolderCardItem } from "./FolderCard";
import type { DirectoryItem, ListingView } from "./files.types";
import type { ItemAction } from "./CardActions";
import type { DriveDragItem } from "./drag-and-drop";
import styles from "./MyFiles.module.css";

export type { FolderCardItem } from "./FolderCard";

export function FolderCards<T extends FolderCardItem>({
  folders, onOpen, onFolderMore, selectedIds, onSelect, starredIds, onAction, dragSelection, onDropItems, onExternalDrop, ariaLabel = "Folders", viewMode = "grid",
}: {
  folders: readonly T[];
  onOpen?: (folder: T) => void;
  onFolderMore?: (folder: T) => void;
  selectedIds?: ReadonlySet<string>;
  onSelect?: (folder: T) => void;
  starredIds?: ReadonlySet<string>;
  onAction?: (action: ItemAction, folder: T) => void;
  dragSelection?: readonly DirectoryItem[];
  onDropItems?: (items: readonly DriveDragItem[], target: T) => void;
  onExternalDrop?: (transfer: DataTransfer, targetId: string | null) => void;
  ariaLabel?: string;
  viewMode?: ListingView;
}) {
  return <section className={[styles.folderGrid, viewMode === "list" && styles.folderList].filter(Boolean).join(" ")} aria-label={ariaLabel}>
    {folders.map((folder) => <FolderCard key={folder.id} folder={folder} onOpen={onOpen} onFolderMore={onFolderMore}
      selected={selectedIds?.has(folder.id)} onSelect={onSelect} isStarred={starredIds?.has(folder.id)} onAction={onAction}
      dragSelection={dragSelection} onDropItems={onDropItems} onExternalDrop={onExternalDrop} />)}
  </section>;
}

