
import { useListingView } from "@/stores/listing-view.store";

import { invalidateFileState, type FileChange } from "@/lib/files/invalidate-file-state";

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { AlertCircle, Check, Download, File, FileStack, Folder, FolderInput, LoaderCircle, Search, Trash2, X, type LucideIcon } from "lucide-react";
import { FileCards } from "@/components/files/FileCards";
import { FilesDialogs } from "@/components/files/FilesDialogs";
import { FolderCards } from "@/components/files/FolderCards";
import { ListingViewToggle } from "@/components/files/ListingViewToggle";
import type { DirectoryItem, VaultFile } from "@/components/files/files.types";
import type { ItemAction } from "@/components/files/CardActions";
import { ThemeSelect } from "@/components/ui/ThemeSelect";
import { createFolder, downloadItem, downloadSelected, getStarredItems, moveItems, moveToTrash, renameItem, toggleStar, updateFolderColor, type StarredItemsResponse } from "@/lib/api/files";
import { fileQueryKeys, recentQueryKeys } from "@/lib/query-keys";
import { folderColorLabels, type FolderColor } from "@/lib/folders/folder-color";
import { useFilesUi } from "@/stores/files-ui.store";
import { useToastStore } from "@/stores/toast.store";
import { mapStarredItems } from "./starred-content.data";
import styles from "./StarredContent.module.css";

type Category = "all" | "files" | "folders";
type SortOrder = "starred-desc" | "updated-desc" | "updated-asc" | "name-asc" | "name-desc";
type OperationRequest = { operation: () => Promise<unknown>; invalidate: readonly QueryKey[]; change: FileChange };

const defaultInvalidations = [fileQueryKeys.starredItems, fileQueryKeys.starredIds, fileQueryKeys.directory.all, fileQueryKeys.trashItems, recentQueryKeys.all] as const;
const filters: { id: Category; label: string; Icon: LucideIcon }[] = [
  { id: "all", label: "All", Icon: FileStack },
  { id: "files", label: "Files", Icon: File },
  { id: "folders", label: "Folders", Icon: Folder },
];
const sortOptions = [
  { value: "starred-desc", label: "Sort: Date starred (Newest)" },
  { value: "updated-desc", label: "Sort: Last modified (Newest)" },
  { value: "updated-asc", label: "Sort: Last modified (Oldest)" },
  { value: "name-asc", label: "Sort: Name (A–Z)" },
  { value: "name-desc", label: "Sort: Name (Z–A)" },
] as const satisfies readonly { value: SortOrder; label: string }[];
const nameCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function timestamp(value: string | undefined) {
  const parsed = value ? Date.parse(value) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function compareItems(a: DirectoryItem & { starredAt?: string }, b: DirectoryItem & { starredAt?: string }, sort: SortOrder) {
  const byName = nameCollator.compare(a.name, b.name);
  if (sort === "name-asc") return byName;
  if (sort === "name-desc") return -byName;
  const timeA = sort === "starred-desc" ? timestamp(a.starredAt) : timestamp(a.modifiedAt);
  const timeB = sort === "starred-desc" ? timestamp(b.starredAt) : timestamp(b.modifiedAt);
  if (timeA !== timeB) return sort === "updated-asc" ? timeA - timeB : timeB - timeA;
  return byName;
}

export function StarredContent() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<Category>("all");
  const [sortBy, setSortBy] = useState<SortOrder>("starred-desc");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useListingView("starred");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const dialog = useFilesUi((state) => state.dialog);
  const activeItem = useFilesUi((state) => state.activeItem);
  const openDialog = useFilesUi((state) => state.openDialog);
  const closeDialog = useFilesUi((state) => state.closeDialog);
  const setMenuId = useFilesUi((state) => state.setMenuId);

  useEffect(() => () => {
    closeDialog();
    setMenuId(null);
  }, [closeDialog, setMenuId]);

  const query = useQuery({
    queryKey: fileQueryKeys.starredItems,
    queryFn: ({ signal }) => getStarredItems(signal),
  });

  const operationMutation = useMutation({
    mutationFn: ({ operation }: OperationRequest) => operation(),
    onSettled: async (_result, _error, request) => {
      if (!request) return;
      await invalidateFileState(queryClient, request.invalidate, request.change);
    },
  });

  const unstarMutation = useMutation({
    mutationFn: (item: DirectoryItem) => toggleStar(item),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: fileQueryKeys.starredItems });
      const previous = queryClient.getQueryData<StarredItemsResponse>(fileQueryKeys.starredItems);
      queryClient.setQueryData<StarredItemsResponse>(fileQueryKeys.starredItems, (current) => current ? {
        files: item.kind === "file" ? current.files.filter((record) => record.id !== item.id) : current.files,
        directories: item.kind === "folder" ? current.directories.filter((record) => record.id !== item.id) : current.directories,
      } : current);
      setSelectedIds((current) => { const next = new Set(current); next.delete(item.id); return next; });
      return { previous };
    },
    onError: (error, _item, context) => {
      if (context?.previous) queryClient.setQueryData(fileQueryKeys.starredItems, context.previous);
      showError({ title: "Could not update Starred", message: error instanceof Error ? error.message : "The item could not be removed." });
    },
    onSuccess: (_result, item) => showSuccess({ title: "Removed from Starred", message: `“${item.name}” was removed from Starred.` }),
    onSettled: () => invalidateFileState(queryClient, [], "star"),
  });

  const mapped = useMemo(() => query.data ? mapStarredItems(query.data) : { files: [], folders: [] }, [query.data]);
  const allItems = useMemo(() => [...mapped.folders, ...mapped.files], [mapped.files, mapped.folders]);
  const starredIds = useMemo(() => new Set(allItems.map((item) => item.id)), [allItems]);
  const selectedItems = useMemo(() => allItems.filter((item) => selectedIds.has(item.id)), [allItems, selectedIds]);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleFolders = useMemo(() => mapped.folders
    .filter((folder) => category !== "files" && (!normalizedSearch || folder.name.toLocaleLowerCase().includes(normalizedSearch)))
    .toSorted((a, b) => compareItems(a, b, sortBy)), [category, mapped.folders, normalizedSearch, sortBy]);
  const visibleFiles = useMemo(() => mapped.files
    .filter((file) => category !== "folders" && (!normalizedSearch || file.name.toLocaleLowerCase().includes(normalizedSearch)))
    .toSorted((a, b) => compareItems(a, b, sortBy)), [category, mapped.files, normalizedSearch, sortBy]);

  async function run(
    operation: () => Promise<unknown>,
    feedback: { title: string; message: string },
    afterSuccess?: () => void,
    invalidate: readonly QueryKey[] = defaultInvalidations,
    change: FileChange = "content",
  ) {
    setActionError(null);
    try {
      await operationMutation.mutateAsync({ operation, invalidate, change });
      showSuccess(feedback);
      afterSuccess?.();
    } catch (error) {
      const message = error instanceof Error ? error.message : "This action failed. Please try again.";
      setActionError(message);
      showError({ title: "Operation failed", message });
    }
  }

  function navigateDirectory(id: string | null) {
    navigate(id ? `/directory/${encodeURIComponent(id)}` : "/directory");
  }

  function openFolder(folder: { id: string }) {
    navigateDirectory(folder.id);
  }

  function handleAction(action: ItemAction, item: DirectoryItem) {
    setActionError(null);
    if (action === "preview") {
      if (item.kind === "folder") openFolder(item);
      else openDialog("preview", item);
    } else if (action === "download") {
      void run(() => downloadItem(item), { title: "Download ready", message: `“${item.name}” is ready.` }, undefined, [], "activity");
    } else if (action === "star") {
      unstarMutation.mutate(item);
    } else if (action === "color") {
      if (item.kind === "folder") openDialog("folder-color", item);
    } else {
      openDialog(action, item);
    }
  }

  function toggleSelection(item: DirectoryItem) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  }

  const filesAndFoldersExist = allItems.length > 0;
  const hasNoVisibleItems = visibleFiles.length === 0 && visibleFolders.length === 0;
  const busy = operationMutation.isPending || unstarMutation.isPending;

  return <section className={styles.section} aria-label="Starred files and folders">
    <div className={styles.statsGrid} aria-label="Starred summary">
      <StatCard label="Total Starred" value={query.isPending ? "—" : allItems.length} Icon={FileStack} tone="violet" />
      <StatCard label="Starred Folders" value={query.isPending ? "—" : mapped.folders.length} Icon={Folder} tone="green" />
      <StatCard label="Starred Files" value={query.isPending ? "—" : mapped.files.length} Icon={File} tone="blue" />
    </div>

    {actionError ? <div className={styles.actionError} role="alert"><AlertCircle aria-hidden="true" />{actionError}<button type="button" onClick={() => setActionError(null)} aria-label="Dismiss error"><X aria-hidden="true" /></button></div> : null}
    {busy ? <div className={styles.progressNotice} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Updating starred items…</div> : null}

    {selectedItems.length ? <div className={styles.selectionBar} role="region" aria-label="Selected starred item actions">
      <span className={styles.selectedCount}><Check aria-hidden="true" />{selectedItems.length} {selectedItems.length === 1 ? "item" : "items"} selected</span>
      <span className={styles.selectionSpacer} />
      <button type="button" disabled={busy} onClick={() => void run(() => downloadSelected(selectedItems), { title: "Download ready", message: `${selectedItems.length} ${selectedItems.length === 1 ? "item is" : "items are"} ready.` }, () => setSelectedIds(new Set()), [], "activity")}><Download aria-hidden="true" />Download</button>
      <button type="button" disabled={busy} onClick={() => openDialog("move")}><FolderInput aria-hidden="true" />Move to…</button>
      <button className={styles.dangerAction} type="button" disabled={busy} onClick={() => openDialog("trash")}><Trash2 aria-hidden="true" />Move to Trash</button>
      <button type="button" onClick={() => setSelectedIds(new Set())}><X aria-hidden="true" />Clear</button>
    </div> : null}

    <div className={styles.toolbar} data-radius-surface="bar">
      <label className={styles.search}>
        <Search aria-hidden="true" />
        <span className={styles.visuallyHidden}>Search starred files and folders</span>
        <input type="search" placeholder="Search starred items…" value={search} onChange={(event) => setSearch(event.target.value)} />
        {search ? <button type="button" onClick={() => setSearch("")} aria-label="Clear search"><X aria-hidden="true" /></button> : null}
      </label>
      <div className={styles.toolbarControls}>
        <div className={styles.filterGroup} data-radius-surface="nested-card" role="group" aria-label="Filter starred items">
          {filters.map(({ id, label, Icon }) => <button key={id} type="button" className={category === id ? styles.filterActive : ""} aria-pressed={category === id} onClick={() => setCategory(id)}><Icon aria-hidden="true" />{label}</button>)}
        </div>
        <div className={styles.sortControl}><ThemeSelect label="Sort starred items" value={sortBy} options={sortOptions} onChange={setSortBy} excludeSelectedOption /></div>
        <ListingViewToggle viewMode={viewMode} onChange={setViewMode} ariaLabel="Starred listing style" />
      </div>
    </div>

    {query.isPending ? <div className={styles.status} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Loading starred items…</div> : null}
    {query.isError && !query.data ? <div className={styles.status} role="alert"><AlertCircle aria-hidden="true" /><span>{query.error.message}</span><button type="button" onClick={() => void query.refetch()}>Try again</button></div> : null}
    {query.isError && query.data ? <div className={styles.status} role="status">Refresh failed. Showing the last loaded Starred items.</div> : null}

    {query.isSuccess && hasNoVisibleItems ? <div className={styles.emptyState} data-radius-surface="card" role="status">
      <FileStack aria-hidden="true" />
      <h2>{filesAndFoldersExist ? "No matching starred items" : "Nothing starred yet"}</h2>
      <p>{filesAndFoldersExist ? "Try a different name or item filter." : "Star a file or folder in My Drive to keep it close at hand."}</p>
      {filesAndFoldersExist && (search || category !== "all") ? <button type="button" onClick={() => { setSearch(""); setCategory("all"); }}>Clear filters</button> : null}
    </div> : null}

    {query.data && visibleFolders.length ? <section className={styles.group} aria-labelledby="starred-folders-title">
      <div className={styles.sectionHeader}><h2 id="starred-folders-title">Folders <span>{visibleFolders.length}</span></h2></div>
      <FolderCards folders={visibleFolders} viewMode={viewMode} onOpen={openFolder} selectedIds={selectedIds} onSelect={toggleSelection} starredIds={starredIds} onAction={handleAction} ariaLabel="Starred folders" />
    </section> : null}

    {query.data && visibleFiles.length ? <section className={styles.group} aria-labelledby="starred-files-title">
      <div className={styles.sectionHeader}><h2 id="starred-files-title">Files <span>{visibleFiles.length}</span></h2></div>
      <FileCards files={visibleFiles} viewMode={viewMode} onOpen={(file: VaultFile) => openDialog("preview", file)} selectedIds={selectedIds} onSelect={toggleSelection} starredIds={starredIds} onAction={handleAction} />
    </section> : null}

    {dialog ? <FilesDialogs key={dialog + (activeItem?.id ?? "")} parentId={null} selected={selectedItems} starredIds={starredIds} busy={busy} error={actionError}
      onCreate={(name) => void run(() => createFolder(name, null), { title: "Folder created", message: `“${name}” is ready.` }, closeDialog)}
      onRename={(item, name) => void run(() => renameItem(item, name), { title: "Rename complete", message: `“${item.name}” is now “${name}”.` }, () => { closeDialog(); setSelectedIds((current) => { const next = new Set(current); next.delete(item.id); return next; }); }, [], "metadata")}
      onMove={(items, targetId) => void run(() => moveItems(items, targetId), { title: "Move complete", message: `${items.length} ${items.length === 1 ? "item was" : "items were"} moved.` }, () => { closeDialog(); setSelectedIds(new Set()); })}
      onTrash={(items) => void run(async () => { for (const item of items) await moveToTrash(item); }, { title: "Moved to Trash", message: `${items.length} ${items.length === 1 ? "item was" : "items were"} moved to Trash.` }, () => { closeDialog(); setSelectedIds(new Set()); })}
      onUpdateFolderColor={(folder, color: FolderColor) => void run(() => updateFolderColor(folder.id, color), { title: "Folder color updated", message: `“${folder.name}” is now ${folderColorLabels[color].toLowerCase()}.` }, closeDialog, [], "metadata")}
      onNavigate={navigateDirectory}
      onItemAction={handleAction}
      onSelectedItemOperationComplete={(item) => setSelectedIds((current) => { const next = new Set(current); next.delete(item.id); return next; })}
    /> : null}
  </section>;
}

function StatCard({ label, value, Icon, tone }: {
  label: string;
  value: number | string;
  Icon: LucideIcon;
  tone: "violet" | "green" | "blue";
}) {
  return <article className={styles.statCard} data-radius-surface="card">
    <div className={`${styles.statIcon} ${styles[tone]}`} aria-hidden="true"><Icon /></div>
    <div className={styles.statCopy}><strong>{value}</strong><span>{label}</span></div>
    <div className={`${styles.statBars} ${styles[tone]}`} aria-hidden="true"><span style={{ height: "32%" }} /><span style={{ height: "48%" }} /><span style={{ height: "70%" }} /><span style={{ height: "87%" }} /></div>
  </article>;
}
