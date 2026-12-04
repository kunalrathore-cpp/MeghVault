
import { useListingView } from "@/stores/listing-view.store";

import { invalidateFileState } from "@/lib/files/invalidate-file-state";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Code2, File, FileStack, FileText, Folder, Image as ImageIcon, LoaderCircle, RotateCcw, Search, Trash2, Video, X, type LucideIcon } from "lucide-react";
import { FileIcon } from "react-file-icon";
import { ColorfulFolderIcon } from "@/components/files/ColorfulFolderIcon";
import { formatFileSize } from "@/components/files/file-format";
import { ListingViewToggle } from "@/components/files/ListingViewToggle";
import type { ByteSize } from "@/components/files/files.types";
import { ThemeSelect } from "@/components/ui/ThemeSelect";
import {
  emptyTrash,
  getTrash,
  permanentlyDeleteTrashItem,
  restoreTrashItem,
} from "@/lib/api/files";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { fileQueryKeys } from "@/lib/query-keys";
import { trashItemKey, mapTrashItems, type TrashCategory, type TrashItem } from "./trash-content.data";
import { useToastStore } from "@/stores/toast.store";
import styles from "./TrashContent.module.css";

type SortOrder = "deleted-desc" | "deleted-asc" | "name-asc" | "name-desc";
type Confirmation =
  | { kind: "empty" }
  | { kind: "delete-one"; item: TrashItem }
  | { kind: "delete-selected" };

const BULK_ACTION_CONCURRENCY = 6;

async function settleTrashActions(items: readonly TrashItem[], action: (item: TrashItem) => Promise<unknown>) {
  const results: PromiseSettledResult<unknown>[] = [];
  for (let start = 0; start < items.length; start += BULK_ACTION_CONCURRENCY) {
    const batch = items.slice(start, start + BULK_ACTION_CONCURRENCY);
    results.push(...await Promise.allSettled(batch.map(action)));
  }
  return results;
}
const filters: { id: TrashCategory; label: string; Icon: LucideIcon }[] = [
  { id: "all", label: "All files", Icon: FileStack },
  { id: "documents", label: "Documents", Icon: FileText },
  { id: "images", label: "Images", Icon: ImageIcon },
  { id: "videos", label: "Videos", Icon: Video },
  { id: "folders", label: "Folders", Icon: Folder },
  { id: "code", label: "Code", Icon: Code2 },
];

const sortOptions = [
  { value: "deleted-desc", label: "Date deleted (newest)" },
  { value: "deleted-asc", label: "Date deleted (oldest)" },
  { value: "name-asc", label: "Name (A–Z)" },
  { value: "name-desc", label: "Name (Z–A)" },
] as const satisfies readonly { value: SortOrder; label: string }[];

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function timestamp(value: string) {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(value: string) {
  const parsed = timestamp(value);
  return parsed ? dateFormatter.format(parsed) : "Unknown date";
}

function formatSize(bytes?: ByteSize) {
  if (bytes === undefined) return "—";
  if (typeof bytes === "number" && (!Number.isFinite(bytes) || bytes < 0)) return "—";
  return formatFileSize(bytes);
}

function itemSearchText(item: TrashItem) {
  return [item.name, item.typeLabel, item.originalLocation, item.source].join(" ").toLocaleLowerCase();
}

function ItemIcon({ item }: { item: TrashItem }) {
  if (item.kind === "folder") {
    return <ColorfulFolderIcon color={item.folderColor ?? "blue"} size={34} />;
  }
  return <FileIcon {...getFileTypeIcon(item.name)} />;
}

function StatCard({ label, value, detail, Icon, tone }: {
  label: string;
  value: number | string;
  detail: string;
  Icon: LucideIcon;
  tone: "red" | "green" | "blue";
}) {
  return <article className={styles.statCard} data-radius-surface="card">
    <span className={styles.statIcon + " " + styles[tone]} aria-hidden="true"><Icon /></span>
    <span className={styles.statCopy}>
      <strong>{value}</strong>
      <span className={styles.statLabel}>{label}</span>
      <span className={styles.statDetail}>{detail}</span>
    </span>
  </article>;
}

function ItemActions({ item, busy, onRestore, onDelete }: {
  item: TrashItem;
  busy: boolean;
  onRestore: (item: TrashItem) => void;
  onDelete: (item: TrashItem) => void;
}) {
  return <div className={styles.itemActions}>
    <button type="button" disabled={busy} onClick={() => onRestore(item)} aria-label={"Restore " + item.name} title="Restore">
      <RotateCcw aria-hidden="true" /><span>Restore</span>
    </button>
    <button className={styles.deleteAction} type="button" disabled={busy} onClick={() => onDelete(item)} aria-label={"Permanently delete " + item.name} title="Delete forever">
      <Trash2 aria-hidden="true" /><span>Delete forever</span>
    </button>
  </div>;
}

function ItemGlyph({ item }: { item: TrashItem }) {
  return <span className={styles.itemGlyph} aria-hidden="true"><ItemIcon item={item} /></span>;
}

export function TrashContent() {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const [category, setCategory] = useState<TrashCategory>("all");
  const [sortBy, setSortBy] = useState<SortOrder>("deleted-desc");
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [viewMode, setViewMode] = useListingView("trash");


  const query = useQuery({
    queryKey: fileQueryKeys.trashItems,
    queryFn: ({ signal }) => getTrash(signal),
  });

  const invalidateTrashRelated = () => invalidateFileState(queryClient);

  const restoreMutation = useMutation({
    mutationFn: restoreTrashItem,
    onSuccess: (_result, item) => {
      setSelectedKeys((current) => { const next = new Set(current); next.delete(trashItemKey(item)); return next; });
      showSuccess({ title: "Item restored", message: "The item was restored to its original folder when available." });
    },
    onError: (error) => showError({ title: "Restore failed", message: error instanceof Error ? error.message : "The item could not be restored." }),
    onSettled: invalidateTrashRelated,
  });

  const deleteMutation = useMutation({
    mutationFn: permanentlyDeleteTrashItem,
    onSuccess: (_result, item) => {
      setSelectedKeys((current) => { const next = new Set(current); next.delete(trashItemKey(item)); return next; });
      showSuccess({ title: "Item permanently deleted", message: "The item and its stored contents were removed." });
    },
    onError: (error) => showError({ title: "Delete failed", message: error instanceof Error ? error.message : "The item could not be deleted." }),
    onSettled: invalidateTrashRelated,
  });

  const emptyMutation = useMutation({
    mutationFn: emptyTrash,
    onSuccess: (result) => {
      setSelectedKeys(new Set());
      showSuccess({
        title: "Trash emptied",
        message: result.deletedFilesCount + " files and " + result.deletedFoldersCount + " folders were permanently deleted.",
      });
    },
    onError: (error) => showError({ title: "Could not empty Trash", message: error instanceof Error ? error.message : "Trash could not be emptied." }),
    onSettled: invalidateTrashRelated,
  });

  const bulkRestoreMutation = useMutation({
    mutationFn: (items: TrashItem[]) => settleTrashActions(items, restoreTrashItem),
    onSettled: invalidateTrashRelated,
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (items: TrashItem[]) => settleTrashActions(items, permanentlyDeleteTrashItem),
    onSettled: invalidateTrashRelated,
  });

  const allItems = useMemo(() => query.data ? mapTrashItems(query.data) : [], [query.data]);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const visibleItems = useMemo(() => allItems
    .filter((item) => (category === "all" || item.category === category))
    .filter((item) => !normalizedSearch || itemSearchText(item).includes(normalizedSearch))
    .toSorted((first, second) => {
      if (sortBy === "name-asc") return collator.compare(first.name, second.name);
      if (sortBy === "name-desc") return collator.compare(second.name, first.name);
      const dateDifference = timestamp(second.deletedAt) - timestamp(first.deletedAt);
      return sortBy === "deleted-desc" ? dateDifference || collator.compare(first.name, second.name) : -dateDifference || collator.compare(first.name, second.name);
    }), [allItems, category, normalizedSearch, sortBy]);

  const selectedItems = useMemo(() => allItems.filter((item) => selectedKeys.has(trashItemKey(item))), [allItems, selectedKeys]);
  const isBusy = restoreMutation.isPending || deleteMutation.isPending || emptyMutation.isPending || bulkRestoreMutation.isPending || bulkDeleteMutation.isPending;
  const { filesCount, foldersCount } = useMemo(() => allItems.reduce((counts, item) => {
    counts[item.kind === "file" ? "filesCount" : "foldersCount"] += 1;
    return counts;
  }, { filesCount: 0, foldersCount: 0 }), [allItems]);
  const categoriesEmpty = visibleItems.length === 0;

  useEffect(() => {
    function handleSelectAll(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "a" || event.defaultPrevented || confirmation) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']"))) return;
      if (!visibleItems.length) return;
      event.preventDefault();
      setSelectedKeys(new Set(visibleItems.map(trashItemKey)));
    }
    document.addEventListener("keydown", handleSelectAll);
    return () => document.removeEventListener("keydown", handleSelectAll);
  }, [confirmation, visibleItems]);

  useEffect(() => {
    if (!confirmation) return;
    function handleDialogKey(event: KeyboardEvent) {
      if (event.key === "Escape" && !isBusy) {
        event.preventDefault();
        setConfirmation(null);
      }
    }
    document.addEventListener("keydown", handleDialogKey);
    return () => document.removeEventListener("keydown", handleDialogKey);
  }, [confirmation, isBusy]);


  async function restoreAll() {
    const results = await bulkRestoreMutation.mutateAsync(allItems);
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = results.length - succeeded;
    setSelectedKeys(new Set());
    if (failed) {
      showError({ title: "Some items could not be restored", message: succeeded + " restored; " + failed + " failed. The list has been refreshed." });
    } else {
      showSuccess({ title: "Items restored", message: succeeded + " items were restored to their original folders when available." });
    }
  }

  async function restoreSelected() {
    const results = await bulkRestoreMutation.mutateAsync(selectedItems);
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = results.length - succeeded;
    setSelectedKeys(new Set());
    if (failed) showError({ title: "Some items could not be restored", message: succeeded + " restored; " + failed + " failed. The list has been refreshed." });
    else showSuccess({ title: "Items restored", message: succeeded + " items were restored." });
  }

  async function permanentlyDeleteSelected() {
    const results = await bulkDeleteMutation.mutateAsync(selectedItems);
    const succeeded = results.filter((result) => result.status === "fulfilled").length;
    const failed = results.length - succeeded;
    setSelectedKeys(new Set());
    setConfirmation(null);
    if (failed) showError({ title: "Some items could not be deleted", message: succeeded + " deleted; " + failed + " failed. The list has been refreshed." });
    else showSuccess({ title: "Items deleted forever", message: succeeded + " items were permanently deleted." });
  }

  function confirmAction() {
    if (!confirmation) return;
    if (confirmation.kind === "empty") {
      emptyMutation.mutate();
    } else if (confirmation.kind === "delete-one") {
      deleteMutation.mutate(confirmation.item);
    } else {
      void permanentlyDeleteSelected();
    }
    setConfirmation(null);
  }

  return <section className={styles.section} aria-label="Trash contents">
    <div className={styles.statsGrid} aria-label="Trash summary">
      <StatCard label="Deleted items" value={query.isPending ? "—" : allItems.length} detail="Files and folders in Trash" Icon={Trash2} tone="red" />
      <StatCard label="Files" value={query.isPending ? "—" : filesCount} detail="Directly deleted files" Icon={File} tone="blue" />
      <StatCard label="Folders" value={query.isPending ? "—" : foldersCount} detail="Directly deleted folders" Icon={Folder} tone="green" />
    </div>

    <div className={styles.categoryBar} data-radius-surface="bar" aria-label="Filter deleted items" role="group">
      {filters.map(({ id, label, Icon }) => <button key={id} type="button" className={category === id ? styles.categoryActive : ""}
        aria-pressed={category === id} onClick={() => setCategory(id)}><Icon aria-hidden="true" />{label}</button>)}
    </div>

    <div className={styles.toolbar} data-radius-surface="bar" aria-label="Trash controls">
      <label className={styles.search}>
        <Search aria-hidden="true" />
        <span className={styles.visuallyHidden}>Search deleted files and folders</span>
        <input type="search" placeholder="Search deleted items…" value={search} onChange={(event) => setSearch(event.target.value)} />
        {search ? <button type="button" onClick={() => setSearch("")} aria-label="Clear search"><X aria-hidden="true" /></button> : null}
      </label>
      <div className={styles.sortControl}><ThemeSelect label="Sort deleted items" value={sortBy} options={sortOptions} onChange={setSortBy} excludeSelectedOption /></div>
      <ListingViewToggle viewMode={viewMode} onChange={setViewMode} ariaLabel="Trash listing style" />
      <div className={styles.toolbarActions}>
        <button className={styles.restoreAll} type="button" onClick={restoreAll} disabled={isBusy || !allItems.length}><RotateCcw aria-hidden="true" />Restore all</button>
        <button className={styles.emptyTrash} type="button" onClick={() => setConfirmation({ kind: "empty" })} disabled={isBusy || !allItems.length}><Trash2 aria-hidden="true" />Empty Trash</button>
      </div>
    </div>

    {selectedItems.length ? <div className={styles.selectionBar} role="region" aria-label="Selected Trash item actions">
      <span>{selectedItems.length} {selectedItems.length === 1 ? "item" : "items"} selected</span>
      <span className={styles.selectionSpacer} />
      <button type="button" onClick={() => void restoreSelected()} disabled={isBusy}><RotateCcw aria-hidden="true" />Restore selected</button>
      <button className={styles.selectionDanger} type="button" onClick={() => setConfirmation({ kind: "delete-selected" })} disabled={isBusy}><Trash2 aria-hidden="true" />Delete forever</button>
      <button type="button" onClick={() => setSelectedKeys(new Set())} disabled={isBusy}><X aria-hidden="true" />Clear</button>
    </div> : null}

    {isBusy ? <div className={styles.progressNotice} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Updating Trash…</div> : null}
    {query.isError && !query.data ? <div className={styles.status} role="alert">
      <AlertCircle aria-hidden="true" /><span>{query.error instanceof Error ? query.error.message : "Trash could not be loaded."}</span>
      <button type="button" onClick={() => void query.refetch()}>Try again</button>
    </div> : null}
    {query.isError && query.data ? <div className={styles.refreshNotice} role="status">Refresh failed. Showing the last loaded Trash items.</div> : null}
    {query.isPending ? <div className={styles.status} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Loading Trash…</div> : null}

    {query.data && categoriesEmpty ? <div className={styles.emptyState} data-radius-surface="card" role="status">
      <Trash2 aria-hidden="true" />
      <h2>{allItems.length ? "No matching deleted items" : "Trash is empty"}</h2>
      <p>{allItems.length ? "Try another search or category." : "Items you delete will appear here until you restore or permanently remove them."}</p>
      {allItems.length && (search || category !== "all") ? <button type="button" onClick={() => { setSearch(""); setCategory("all"); }}>Clear filters</button> : null}
    </div> : null}

    {query.data && visibleItems.length ? viewMode === "list" ? <div className={styles.listSurface} data-radius-surface="card" aria-label="Deleted items">
      <div className={styles.tableHeader} aria-hidden="true">
        <span>Name</span><span>Original location</span><span>Deleted on</span><span>Size</span><span>Actions</span>
      </div>
      {visibleItems.map((item) => {
        const key = trashItemKey(item);
        const isSelected = selectedKeys.has(key);
        return <div className={`${styles.trashRow} ${isSelected ? styles.selectedRow : ""}`} key={key} data-selected={isSelected}>
          <div className={styles.nameCell}>
            <ItemGlyph item={item} />
            <span className={styles.nameText} title={item.name}>{item.name}</span>
          </div>
          <span className={styles.locationCell} title={item.originalLocation}><ColorfulFolderIcon color="blue" size={17} />{item.originalLocation}</span>
          <time className={styles.deletedLabel} dateTime={item.deletedAt || undefined}>{formatDate(item.deletedAt)}</time>
          <span className={styles.sizeLabel}>{formatSize(item.sizeBytes)}</span>
          <ItemActions item={item} busy={isBusy} onRestore={(target) => restoreMutation.mutate(target)} onDelete={(target) => setConfirmation({ kind: "delete-one", item: target })} />
        </div>;
      })}
    </div> : <div className={styles.trashGrid} aria-label="Deleted items">
      {visibleItems.map((item) => {
        const key = trashItemKey(item);
        return <article className={`${styles.trashCard} ${selectedKeys.has(key) ? styles.selectedCard : ""}`} key={key} data-radius-surface="card">
          <div className={styles.cardTop}>
            <ItemGlyph item={item} />
            <span className={styles.typeBadge}>{item.typeLabel}</span>
          </div>
          <h3 className={styles.cardName} title={item.name}>{item.name}</h3>
          <p className={styles.cardLocation} title={item.originalLocation}><Folder aria-hidden="true" />{item.originalLocation}</p>
          <div className={styles.cardMeta}><span>Deleted {formatDate(item.deletedAt)}</span><span>{formatSize(item.sizeBytes)}</span></div>
          <ItemActions item={item} busy={isBusy} onRestore={(target) => restoreMutation.mutate(target)} onDelete={(target) => setConfirmation({ kind: "delete-one", item: target })} />
        </article>;
      })}
    </div> : null}

    {confirmation ? <div className={styles.dialogBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !isBusy) setConfirmation(null); }}>
      <section className={styles.confirmPanel} role="alertdialog" aria-modal="true" aria-labelledby="trash-confirm-title" aria-describedby="trash-confirm-message">
        <span className={styles.confirmIcon} aria-hidden="true"><Trash2 /></span>
        <div className={styles.confirmCopy}>
          <h2 id="trash-confirm-title">{confirmation.kind === "empty" ? "Empty Trash?" : "Permanently delete items?"}</h2>
          <p id="trash-confirm-message">{confirmation.kind === "empty"
            ? "This permanently deletes every item in Trash. This action cannot be undone."
            : confirmation.kind === "delete-one"
              ? "“" + confirmation.item.name + "” and its contents will be permanently removed. This action cannot be undone."
              : selectedItems.length + " selected items and any folder contents will be permanently removed. This action cannot be undone."}</p>
        </div>
        <div className={styles.confirmActions}>
          <button type="button" onClick={() => setConfirmation(null)} disabled={isBusy}>Cancel</button>
          <button className={styles.confirmDanger} type="button" onClick={confirmAction} disabled={isBusy}>
            {isBusy ? "Working…" : confirmation.kind === "empty" ? "Empty Trash" : "Delete forever"}
          </button>
        </div>
      </section>
    </div> : null}
  </section>;
}
