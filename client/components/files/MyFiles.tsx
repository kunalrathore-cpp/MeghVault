
import { useListingView } from "@/stores/listing-view.store";

import { invalidateFileState, type FileChange } from "@/lib/files/invalidate-file-state";

import { getCurrentUserProfile } from "@/lib/api/user-profile";
import { validateStorageSize } from "@/lib/storage";
import { validateUploadSize } from "@/lib/upload-limit";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertCircle, Check, Download, File, FileStack, Folder, FolderInput, FolderPlus, LoaderCircle, Plus, Search, Trash2, UploadCloud, X } from "lucide-react";
import { WorkspacePageHeader } from "@/components/main-layout/WorkspacePageHeader";
import { DirectoryLoadError, getDirectoryListing } from "@/lib/api/directory";
import { DirectoryFailure } from "./DirectoryFailure";
import { createFolder, downloadItem, downloadSelected, getStarredIds, moveItems, moveToTrash, renameItem, toggleStar, updateFolderColor } from "@/lib/api/files";
import { fileQueryKeys } from "@/lib/query-keys";
import { folderColorLabels, type FolderColor } from "@/lib/folders/folder-color";
import { useFilesUi } from "@/stores/files-ui.store";
import { useToastStore } from "@/stores/toast.store";
import { FolderCards } from "./FolderCards";
import { FileCards } from "./FileCards";
import { ListingViewToggle } from "./ListingViewToggle";
import { FilesDialogs } from "./FilesDialogs";
import { ImportSources } from "./imports/ImportSources";
import { sourceLabels } from "./SourceBadge";
import { useUploadManager } from "./UploadProvider";
import type { DirectoryItem, FilesActions, VaultFile, VaultFolder } from "./files.types";
import type { ItemAction } from "./CardActions";
import { BreadcrumbTrail } from "./BreadcrumbTrail";
import { readExternalDropContents, useExternalFileDrop, type DriveDragItem } from "./drag-and-drop";
import { ThemeSelect } from "@/components/ui/ThemeSelect";
import styles from "./MyFiles.module.css";

type Filter = "all" | "files" | "folders";
type SortOrder = "date-desc" | "date-asc" | "name-asc" | "name-desc";
type FileOperation = { operation: () => Promise<unknown>; invalidate: readonly QueryKey[]; change?: FileChange };
const sortOptions = [
  { value: "date-desc", label: "Sort: Updated (Newest)" },
  { value: "date-asc", label: "Sort: Updated (Oldest)" },
  { value: "name-asc", label: "Sort: Name (A-Z)" },
  { value: "name-desc", label: "Sort: Name (Z-A)" },
] as const satisfies readonly { value: SortOrder; label: string }[];
const itemNameCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const emptyItems: readonly DirectoryItem[] = [];
function getItemTimestamp(item: DirectoryItem) {
  const timestamp = Date.parse(item.modifiedAt);
  if (Number.isFinite(timestamp) && timestamp > 0) return timestamp;
  if (/^[a-f\d]{24}$/i.test(item.id)) {
    const objectIdTimestamp = Number.parseInt(item.id.slice(0, 8), 16) * 1000;
    if (Number.isFinite(objectIdTimestamp) && objectIdTimestamp > 0) return objectIdTimestamp;
  }
  return 0;
}
function compareItems(a: DirectoryItem, b: DirectoryItem, sortBy: SortOrder) {
  const nameOrder = itemNameCollator.compare(a.name, b.name);
  if (sortBy === "name-asc") return nameOrder;
  if (sortBy === "name-desc") return -nameOrder;
  const timeDifference = getItemTimestamp(a) - getItemTimestamp(b);
  if (timeDifference !== 0) return sortBy === "date-asc" ? timeDifference : -timeDifference;
  return nameOrder;
}
const filters = [
  { id: "all", label: "All", Icon: FileStack },
  { id: "files", label: "Files", Icon: File },
  { id: "folders", label: "Folders", Icon: Folder },
] as const;

export function MyFiles({ onImport, directoryId = null }: Pick<FilesActions, "onImport"> & { directoryId?: string | null }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sortBy, setSortBy] = useState<SortOrder>("date-desc");
  const [viewMode, changeViewMode] = useListingView("files");
  const [search, setSearch] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const searchRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const navigateRoute = useNavigate();
  const parentId = directoryId;
  const queryClient = useQueryClient();
  const { enqueueFiles } = useUploadManager();
  const selectedIds = useFilesUi((state) => state.selectedIds);
  const clearSelected = useFilesUi((state) => state.clearSelected);
  const removeSelected = useFilesUi((state) => state.removeSelected);
  const replaceSelected = useFilesUi((state) => state.replaceSelected);
  const toggleSelected = useFilesUi((state) => state.toggleSelected);
  const openDialog = useFilesUi((state) => state.openDialog);
  const dialog = useFilesUi((state) => state.dialog);
  const activeItem = useFilesUi((state) => state.activeItem);
  const closeDialog = useFilesUi((state) => state.closeDialog);
  const setMenuId = useFilesUi((state) => state.setMenuId);
  const listing = useQuery({ queryKey: fileQueryKeys.directory.listing(parentId), queryFn: ({ signal }) => getDirectoryListing(parentId, signal),
    retry: (count, error) => !(error instanceof DirectoryLoadError && [401, 403, 404].includes(error.status)) && count < 1,
  });
  const breadcrumbs = listing.data?.breadcrumbs ?? (parentId
    ? [{ id: null, name: "My Drive" }, { id: parentId, name: "Folder" }]
    : [{ id: null, name: "My Drive" }]);
  const currentDirectory = listing.data?.currentDirectory ?? null;
  const parentBreadcrumbId = breadcrumbs.length > 1 ? breadcrumbs.at(-2)?.id ?? null : null;
  const starred = useQuery({ queryKey: fileQueryKeys.starredIds, queryFn: ({ signal }) => getStarredIds(signal) });
  const mutation = useMutation({
    mutationFn: ({ operation }: FileOperation) => operation(),
    onSettled: (_data, _error, request) => invalidateFileState(queryClient, request?.invalidate, request?.change),
  });
  const mutateFileOperation = mutation.mutateAsync;
  const items = listing.data?.items ?? emptyItems;
  const selectedItems = useMemo(() => items.filter((item) => selectedIds.has(item.id)), [items, selectedIds]);
  const starredIds = useMemo(() => new Set(starred.data ?? []), [starred.data]);
  const visible = useMemo(() => items.filter((item) => (item.name + " " + sourceLabels[item.source]).toLowerCase().includes(search.trim().toLowerCase())), [items, search]);
  const folders = useMemo(() => visible.filter((item): item is VaultFolder => item.kind === "folder").toSorted((a, b) => compareItems(a, b, sortBy)), [visible, sortBy]);
  const files = useMemo(() => visible.filter((item): item is VaultFile => item.kind === "file").toSorted((a, b) => compareItems(a, b, sortBy)), [visible, sortBy]);
  const showFolders = filter !== "files" && folders.length > 0;
  const showFiles = filter !== "folders" && (files.length > 0 || (folders.length > 0 && !search.trim()));
  const noMatches = Boolean(search.trim()) && visible.length === 0;
  const visibleItems = useMemo(() => filter === "files" ? files : filter === "folders" ? folders : [...folders, ...files], [filter, files, folders]);
  const isAllVisibleSelected = visibleItems.length > 0 && visibleItems.every((item) => selectedIds.has(item.id));

  const handleSelectAllVisible = useCallback(() => {
    if (!visibleItems.length) return;
    if (isAllVisibleSelected) clearSelected();
    else replaceSelected(visibleItems.map((item) => item.id));
  }, [clearSelected, isAllVisibleSelected, replaceSelected, visibleItems]);

  const toggleItemSelection = useCallback((item: DirectoryItem) => toggleSelected(item.id), [toggleSelected]);

  const handleSelectionShortcut = useCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || dialog) return;
    const target = event.target;
    if (target instanceof Element && (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"], [role="listbox"], [role="option"], [role="menu"], [role="dialog"], [aria-haspopup="listbox"]') || (target instanceof HTMLElement && target.isContentEditable))) return;

    if (event.key === "Escape" && selectedItems.length > 0) {
      event.preventDefault();
      clearSelected();
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "a" && visibleItems.length > 0) {
      event.preventDefault();
      handleSelectAllVisible();
    }
  }, [clearSelected, dialog, handleSelectAllVisible, selectedItems.length, visibleItems.length]);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) { if (event.altKey && event.code === "KeyK") { event.preventDefault(); searchRef.current?.focus(); } }
    function closeMenu(event: MouseEvent) { if (!(event.target instanceof Element) || !event.target.closest('[role="menu"], [aria-haspopup="menu"]')) setMenuId(null); }
    window.addEventListener("keydown", focusSearch);
    window.addEventListener("keydown", handleSelectionShortcut);
    window.addEventListener("click", closeMenu);
    return () => { window.removeEventListener("keydown", focusSearch); window.removeEventListener("keydown", handleSelectionShortcut); window.removeEventListener("click", closeMenu); };
  }, [handleSelectionShortcut, setMenuId]);

  useEffect(() => {
    if (!listing.isSuccess) return;
    const visibleIds = new Set(visibleItems.map((item) => item.id));
    if ([...selectedIds].some((id) => !visibleIds.has(id))) {
      replaceSelected(visibleItems.filter((item) => selectedIds.has(item.id)).map((item) => item.id));
    }
  }, [listing.isSuccess, replaceSelected, selectedIds, visibleItems]);

  useEffect(() => () => { clearSelected(); setMenuId(null); }, [clearSelected, setMenuId]);

  function navigate(nextDirectoryId: string | null) {
    if (nextDirectoryId === parentId) return;
    clearSelected();
    setSearch("");
    setMenuId(null);
    setActionError(null);
    navigateRoute(nextDirectoryId ? `/directory/${encodeURIComponent(nextDirectoryId)}` : "/directory");
  }

  async function run(
    operation: () => Promise<unknown>,
    feedback: { title: string; message: string },
    success?: () => void,
    invalidate: readonly QueryKey[] = [fileQueryKeys.directory.listing(parentId)],
    change: FileChange = "content",
  ) {
    setActionError(null);
    try {
      await mutation.mutateAsync({ operation, invalidate, change });
      showSuccess(feedback);
      success?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "This action failed. Please try again.";
      setActionError(message);
      showError({ title: "Operation failed", message });
    }
  }

  function handleUpload(fileList: FileList) {
    if (!fileList.length) return;
    setActionError(null);
    enqueueFiles(fileList, parentId);
  }

  const handleExternalDrop = useCallback((transfer: DataTransfer, targetId: string | null) => {
    setActionError(null);
    // Capture the transfer while the drop event is active; browsers clear it after dispatch.
    const contentsPromise = readExternalDropContents(transfer);
    let createdFolderCount = 0;
    let queuedFileCount = 0;

    void mutateFileOperation({ operation: async () => {
      const contents = await contentsPromise;
      if (!contents.files.length && !contents.directories.length) {
        throw new Error("No readable files or folders were found in that drop.");
      }

      const account = await getCurrentUserProfile();
      const storage = targetId ? (await getDirectoryListing(targetId)).uploadStorage : account.storage;
      let totalBytes = 0;
      for (const dropped of contents.files) { validateUploadSize(dropped.file, account.maxUploadSize); totalBytes += dropped.file.size; }
      validateStorageSize({ name: "Dropped items", size: totalBytes }, storage);

      const folderIds = new Map<string, string | null>([[JSON.stringify([]), targetId]]);
      const directoryPaths = [...contents.directories].sort((a, b) => a.length - b.length || a.join("/").localeCompare(b.join("/")));

      for (const pathSegments of directoryPaths) {
        const name = pathSegments.at(-1);
        if (!name) continue;
        const parentPath = pathSegments.slice(0, -1);
        const parentKey = JSON.stringify(parentPath);
        if (!folderIds.has(parentKey)) throw new Error("A dropped folder path could not be resolved.");
        const folderParentId = folderIds.get(parentKey) ?? null;
        const before = await getDirectoryListing(folderParentId);
        const previousIds = new Set(before.items.map((item) => item.id));
        await createFolder(name, folderParentId);
        const after = await getDirectoryListing(folderParentId);
        const created = after.items.find((item): item is VaultFolder =>
          item.kind === "folder" && item.name === name && !previousIds.has(item.id));
        if (!created) throw new Error("A folder was created but could not be resolved. Refresh and retry the upload.");
        folderIds.set(JSON.stringify(pathSegments), created.id);
        createdFolderCount += 1;
      }

      const filesByParent = new Map<string | null, File[]>();
      for (const dropped of contents.files) {
        const folderKey = JSON.stringify(dropped.directorySegments);
        if (!folderIds.has(folderKey)) throw new Error("A dropped file folder path could not be resolved.");
        const fileParentId = folderIds.get(folderKey) ?? null;
        const group = filesByParent.get(fileParentId) ?? [];
        group.push(dropped.file);
        filesByParent.set(fileParentId, group);
      }
      for (const [fileParentId, droppedFiles] of filesByParent) {
        await enqueueFiles(droppedFiles, fileParentId);
        queuedFileCount += droppedFiles.length;
      }
      return { queuedFileCount, createdFolderCount };
    }, invalidate: [fileQueryKeys.directory.listing(targetId)] }).then(() => {
      showSuccess(queuedFileCount
        ? { title: "Upload queued", message: queuedFileCount + " " + (queuedFileCount === 1 ? "file is" : "files are") + " being uploaded" + (createdFolderCount ? " into " + createdFolderCount + " new " + (createdFolderCount === 1 ? "folder" : "folders") : "") + "." }
        : { title: "Folders added", message: createdFolderCount + " " + (createdFolderCount === 1 ? "folder was" : "folders were") + " created." });
    }).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : "The dropped items could not be added.";
      const message = createdFolderCount
        ? reason + " " + createdFolderCount + " " + (createdFolderCount === 1 ? "folder was" : "folders were") + " already created."
        : reason;
      setActionError(message);
      showError({ title: "Drop could not be completed", message });
    });
  }, [enqueueFiles, mutateFileOperation, showError, showSuccess]);

  function moveDraggedItems(dragged: readonly DriveDragItem[], targetId: string | null, targetName: string) {
    const availableItems = new Map(items.map((item) => [item.id, item]));
    const unique = new Map<string, DirectoryItem>();
    for (const dragItem of dragged) {
      const item = availableItems.get(dragItem.itemId);
      if (item && item.kind === dragItem.kind) unique.set(item.id, item);
    }
    const moving = [...unique.values()];
    if (!moving.length) return;
    if (moving.length > 200) {
      const message = "Move up to 200 items at a time.";
      setActionError(message);
      showError({ title: "Too many items to move", message });
      return;
    }
    if (moving.some((item) => item.kind === "folder" && item.id === targetId)) {
      const message = "A folder cannot be moved into itself.";
      setActionError(message);
      showError({ title: "Move not allowed", message });
      return;
    }
    const itemsToMove = moving.filter((item) => targetId === null ? parentId !== null : item.parentId !== targetId);
    if (!itemsToMove.length) return;
    void run(() => moveItems(itemsToMove, targetId), {
      title: "Move complete",
      message: itemsToMove.length + " " + (itemsToMove.length === 1 ? "item was" : "items were") + " moved to “" + targetName + "”.",
    }, () => removeSelected(itemsToMove.map((item) => item.id)), [
      fileQueryKeys.directory.listing(parentId),
      fileQueryKeys.directory.listing(targetId),
    ]);
  }

  function handleInternalDrop(dragged: readonly DriveDragItem[], targetFolder: VaultFolder) {
    moveDraggedItems(dragged, targetFolder.id, targetFolder.name);
  }

  function handleBreadcrumbDrop(dragged: readonly DriveDragItem[], targetId: string | null, targetName: string) {
    moveDraggedItems(dragged, targetId, targetName);
  }

  const handlePageExternalDrop = useCallback((transfer: DataTransfer) => {
    handleExternalDrop(transfer, parentId);
  }, [handleExternalDrop, parentId]);
  const isExternalDragOver = useExternalFileDrop(handlePageExternalDrop);

  function handleAction(action: ItemAction, item: DirectoryItem) {
    setActionError(null);
    if (action === "color") {
      if (item.kind === "folder") openDialog("folder-color", item);
    } else if (action === "preview") {
      if (item.kind === "folder") navigate(item.id);
      else openDialog("preview", item);
    } else if (action === "download") void run(() => downloadItem(item), { title: "Download ready", message: `“${item.name}” is ready.` }, () => removeSelected([item.id]), [], "activity");
    else if (action === "star") void run(() => toggleStar(item), { title: starredIds.has(item.id) ? "Removed from Starred" : "Added to Starred", message: `“${item.name}” was updated.` }, () => removeSelected([item.id]), [fileQueryKeys.starredIds, fileQueryKeys.starredItems], "star");
    else openDialog(action, item);
  }

  const emptyCopy = noMatches ? { title: "No matching items", description: "Try another file name or source." }
    : filter === "files" ? { title: "No files here yet", description: "Upload a file to add it here." }
    : filter === "folders" ? { title: "No folders here yet", description: "Create a folder to organize your files." }
    : items.length === 0 && !parentId ? { title: "Your drive is empty", description: "Upload a file or create a folder to get started." }
    : { title: "This folder is empty", description: "Upload a file or create a folder here." };

  if (listing.isError) return <DirectoryFailure error={listing.error} busy={listing.isFetching} retry={() => { void listing.refetch(); }} />;

  return <div className={styles.page}>
    {isExternalDragOver ? <div className={styles.externalDropOverlay} role="status" aria-live="polite">
      <span><UploadCloud aria-hidden="true" /></span>
      <strong>Drop files or folders to upload</strong>
      <small>Items will be added to {currentDirectory?.name ?? "My Drive"}.</small>
    </div> : null}
    <WorkspacePageHeader id="my-drive-title" title="My Drive" description="All your files, beautifully organized & easy to manage." icon={Folder} clayIcon="folder" actions={<>
      <input className={styles.srOnly} ref={uploadRef} type="file" multiple tabIndex={-1} aria-label="Choose files to upload" onChange={(event) => { if (event.target.files?.length) handleUpload(event.target.files); event.target.value = ""; }} />
      <button className={styles.uploadButton} type="button" disabled={mutation.isPending} onClick={() => uploadRef.current?.click()}><Plus aria-hidden="true" />Upload</button>
      <button className={styles.newFolderButton} type="button" onClick={() => { setActionError(null); openDialog("create"); }}><FolderPlus aria-hidden="true" />New Folder</button>
    </>} />
    {actionError ? <div className={styles.actionError} role="alert"><AlertCircle aria-hidden="true" />{actionError}<button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error"><X /></button></div> : null}
    {mutation.isPending ? <div className={styles.progressNotice} role="status"><LoaderCircle className={styles.spinner} />Working on your files…</div> : null}
    {selectedItems.length ? <div className={styles.bulkBar} role="region" aria-label="Selected item actions">
      <span className={styles.selectedCount}><Check aria-hidden="true" />{selectedItems.length} {selectedItems.length === 1 ? "item" : "items"} selected</span>
      <span className={styles.bulkKinds}>{selectedItems.filter((item) => item.kind === "folder").length} folders · {selectedItems.filter((item) => item.kind === "file").length} files</span>
      <span className={styles.bulkSpacer} />
      <button type="button" disabled={mutation.isPending} onClick={() => void run(() => downloadSelected(selectedItems), { title: "Download ready", message: `${selectedItems.length} ${selectedItems.length === 1 ? "item is" : "items are"} ready.` }, () => removeSelected(selectedItems.map((item) => item.id)), [], "activity")}><Download />Download {selectedItems.length > 1 ? "(.zip)" : ""}</button>
      <button type="button" disabled={mutation.isPending} onClick={() => { setActionError(null); openDialog("move"); }}><FolderInput />Move to…</button>
      <button className={styles.bulkTrash} type="button" disabled={mutation.isPending} onClick={() => { setActionError(null); openDialog("trash"); }}><Trash2 />Move to Trash</button>
      <button type="button" onClick={clearSelected}><X />Cancel</button>
    </div> : null}
    <div className={styles.toolbar}>
      <label className={styles.search}><Search aria-hidden="true" /><span className={styles.srOnly}>Search files and folders</span><input ref={searchRef} type="search" placeholder="Search files and folders..." value={search} onChange={(event) => setSearch(event.target.value)} /><kbd>Alt / K</kbd></label>
      <div className={styles.toolbarControls}>
        <div className={styles.filterGroup} data-radius-surface="nested-card" aria-label="Item type" role="group">{filters.map(({ id, label, Icon }) => <button key={id} className={filter === id ? styles.filterActive : ""} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}><Icon aria-hidden="true" />{label}</button>)}</div>
        <ListingViewToggle viewMode={viewMode} onChange={changeViewMode} />
        <div className={styles.sortControl}>
          <ThemeSelect label="Sort files and folders" value={sortBy} options={sortOptions} onChange={setSortBy} />
        </div>
      </div>
    </div>
    <ImportSources onImport={onImport} targetDirId={parentId} />
    <BreadcrumbTrail breadcrumbs={breadcrumbs} currentFolder={currentDirectory} onNavigate={navigate}
      onCreateFolder={() => { setActionError(null); openDialog("create"); }}
      onUpload={() => uploadRef.current?.click()}
      onDownloadCurrentFolder={currentDirectory ? () => void run(() => downloadItem(currentDirectory), { title: "Download ready", message: `“${currentDirectory.name}” is ready.` }, undefined, [], "activity") : undefined}
      onShowDetails={currentDirectory ? () => openDialog("details", currentDirectory) : undefined}
      onDropItems={handleBreadcrumbDrop}
    />
    {listing.isPending ? <section className={styles.emptyState} data-radius-surface="card" role="status"><span><LoaderCircle className={styles.spinner} /></span><h2>Loading your files</h2><p>Fetching this folder from your secure storage.</p></section> : null}
    {listing.isSuccess ? <>
      {showFolders ? <section className={styles.itemSection} aria-labelledby="root-folders-title"><h2 className={styles.itemSectionTitle} id="root-folders-title">Folders</h2><FolderCards folders={folders} viewMode={viewMode} onOpen={(folder) => navigate(folder.id)} selectedIds={selectedIds} onSelect={toggleItemSelection} starredIds={starredIds} onAction={handleAction} dragSelection={selectedItems} onDropItems={handleInternalDrop} onExternalDrop={handleExternalDrop} ariaLabel="Folders in this location" /></section> : null}
      {showFiles ? <section className={styles.itemSection} aria-labelledby="root-files-title"><h2 className={styles.itemSectionTitle} id="root-files-title">Files</h2><FileCards files={files} viewMode={viewMode} parentId={parentId} dragSelection={selectedItems} onUpload={handleUpload} onExternalDrop={handleExternalDrop} onOpen={(file) => openDialog("preview", file)} onSelect={toggleItemSelection} selectedIds={selectedIds} starredIds={starredIds} onAction={handleAction} /></section> : null}
      {!showFolders && !showFiles ? <section className={styles.driveEmptyState} data-radius-surface="card" aria-labelledby="drive-empty-title"><span className={styles.driveEmptyIcon}><Folder aria-hidden="true" /></span><h2 id="drive-empty-title">{emptyCopy.title}</h2><p>{emptyCopy.description}</p><div className={styles.driveEmptyActions}><button className={styles.uploadButton} type="button" onClick={() => uploadRef.current?.click()}><Plus aria-hidden="true" />Upload File</button><button className={styles.newFolderButton} type="button" onClick={() => openDialog("create")}><FolderPlus aria-hidden="true" />New Folder</button></div>{parentId ? <button className={styles.emptyBackButton} type="button" onClick={() => navigate(parentBreadcrumbId)}>Back to parent folder</button> : null}</section> : null}
    </> : null}
    {dialog ? <FilesDialogs key={dialog + (activeItem?.id ?? "")} parentId={parentId} selected={selectedItems} starredIds={starredIds} busy={mutation.isPending} error={actionError}
      onCreate={(name) => void run(() => createFolder(name, parentId), { title: "Folder created", message: `“${name}” is ready.` }, closeDialog)}
      onRename={(item, name) => void run(() => renameItem(item, name), { title: "Rename complete", message: `“${item.name}” is now “${name}”.` }, () => { closeDialog(); removeSelected([item.id]); }, [], "metadata")}
      onMove={(moveSelection, targetId) => void run(() => moveItems(moveSelection, targetId), { title: "Move complete", message: `${moveSelection.length} ${moveSelection.length === 1 ? "item was" : "items were"} moved.` }, () => { closeDialog(); removeSelected(moveSelection.map((item) => item.id)); }, [fileQueryKeys.directory.listing(parentId), fileQueryKeys.directory.listing(targetId)])}
      onTrash={(trashSelection) => void run(async () => { for (const item of trashSelection) await moveToTrash(item); }, { title: "Moved to Trash", message: `${trashSelection.length} ${trashSelection.length === 1 ? "item was" : "items were"} moved to Trash.` }, () => { closeDialog(); removeSelected(trashSelection.map((item) => item.id)); }, [fileQueryKeys.directory.listing(parentId), fileQueryKeys.trashItems])}
      onUpdateFolderColor={(folder, color: FolderColor) => void run(() => updateFolderColor(folder.id, color), { title: "Folder color updated", message: `“${folder.name}” is now ${folderColorLabels[color].toLowerCase()}.` }, closeDialog, [], "metadata")}
      onNavigate={navigate}
      onItemAction={handleAction}
      onSelectedItemOperationComplete={(item) => removeSelected([item.id])}
    /> : null}
  </div>;
}

