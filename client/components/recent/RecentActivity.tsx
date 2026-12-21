
import { useListingView } from "@/stores/listing-view.store";

import { invalidateFileState, type FileChange } from "@/lib/files/invalidate-file-state";

import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileIcon } from "react-file-icon";
import { Icon } from "@iconify/react";
import googleDriveLogo from "@iconify-icons/logos/google-drive-2020";
import googlePhotosLogo from "@iconify-icons/logos/google-photos-2020";
import githubLogo from "@iconify-icons/logos/github-icon";
import { Activity as ActivityIcon, CalendarDays, ChevronDown, Download, Eye, FileUp, Folder, FolderOpen, Grid2X2, List, LoaderCircle, MoreHorizontal, Pencil, RotateCcw, Search, Share2, Star, Trash2, Upload } from "lucide-react";
import { MeghVaultLogo } from "@/components/brand/MeghVaultLogo";
import { FilesDialogs } from "@/components/files/FilesDialogs";
import { CardActions } from "@/components/files/CardActions";
import { ColorfulFolderIcon } from "@/components/files/ColorfulFolderIcon";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { clearRecentActivities, getRecentActivities, type RecentActivityRecord } from "@/lib/api/activity";
import { createFolder, downloadItem, getStarredIds, moveItems, moveToTrash, renameItem, toggleStar, updateFolderColor } from "@/lib/api/files";
import { fileQueryKeys, homeQueryKeys, recentQueryKeys } from "@/lib/query-keys";
import { folderColorKeys, folderColorLabels, type FolderColor } from "@/lib/folders/folder-color";
import { useFilesUi } from "@/stores/files-ui.store";
import { useToastStore } from "@/stores/toast.store";
import type { DirectoryItem } from "@/components/files/files.types";
import type { ItemAction } from "@/components/files/CardActions";
import { activityDescription, activitySize, activitySource, groupActivities, sourceLabels, timeBucket, type ActivityFilter, type ActivitySource, type TimeFilter } from "./recent-activity.data";
import styles from "./RecentActivity.module.css";

const primaryFilters = [
  { id: "all", label: "All Activity", icon: List },
  { id: "view", label: "Opened", icon: Eye },
  { id: "upload", label: "Uploaded", icon: Upload },
  { id: "download", label: "Downloaded", icon: Download },
  { id: "share", label: "Shared", icon: Share2 },
] as const;
const moreFilters: { id: ActivityFilter; label: string }[] = [
  { id: "rename", label: "Renamed" }, { id: "star", label: "Starred" },
  { id: "restore", label: "Restored" }, { id: "trash", label: "Moved to Trash" },
  { id: "import", label: "Imported" }, { id: "move", label: "Moved" }, { id: "color", label: "Folder color" },
];
const sourceIcons = { "google-drive": googleDriveLogo, "google-photos": googlePhotosLogo, github: githubLogo } as const;
function asDirectoryItem(record: RecentActivityRecord): DirectoryItem {
  const base = { id: record.resourceId, name: record.name, parentId: record.parentDirId ?? null, modifiedAt: record.createdAt };
  const source = activitySource(record.source);
  if (record.resourceType === "directory") return { ...base, kind: "folder", source: source === "google-photos" || source === "other" ? "meghvault" : source, color: folderColorKeys.find((color) => color === record.folderColor) ?? "blue", sizeBytes: record.size ?? undefined };
  return { ...base, kind: "file", source: source === "other" ? "meghvault" : source, sizeBytes: record.size ?? undefined };
}

function recordTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown time" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function ActivityRow({ record, grid, starred, onOpen, onAction }: {
  record: RecentActivityRecord; grid: boolean; starred: boolean;
  onOpen: (record: RecentActivityRecord) => void;
  onAction: (action: ItemAction, record: RecentActivityRecord) => void;
}) {
  const menuId = useFilesUi((state) => state.menuId);
  const menuOpen = menuId === record.resourceId;
  const item = asDirectoryItem(record);
  const available = record.status === "active";
  const source = activitySource(record.source);
  const label = record.resourceType === "directory" ? "Open folder" : "Preview";
  const ActionIcon = record.action === "upload" ? Upload : record.action === "view" ? Eye : record.action === "download" ? Download : record.action === "share" ? Share2 : record.action === "trash" ? Trash2 : record.action === "rename" ? Pencil : record.action === "move" ? FolderOpen : record.action === "star" ? Star : record.action === "restore" ? RotateCcw : ActivityIcon;
  const actionLabel = record.action === "view" ? "Opened" : record.action === "upload" ? "Uploaded" : record.action === "download" ? "Downloaded" : record.action === "share" ? "Shared" : record.action === "rename" ? "Renamed" : record.action === "trash" ? "In Trash" : record.action === "import" ? "Imported" : record.action === "restore" ? "Restored" : record.action === "move" ? "Moved" : record.action === "star" ? "Starred" : "Updated";
  return <div className={`${styles.activityRow} ${grid ? styles.gridRow : ""} ${menuOpen ? styles.menuOpen : ""}`} data-radius-surface={grid ? "card" : undefined}>
    <div className={styles.nameCell}>
      <span className={styles.fileIcon} aria-hidden="true">{record.resourceType === "directory" ? <ColorfulFolderIcon color={folderColorKeys.find((color) => color === record.folderColor) ?? "blue"} size={34} /> : <FileIcon {...getFileTypeIcon(record.name)} />}</span>
      <button className={styles.fileName} type="button" title={record.name} disabled={!available} onClick={() => onOpen(record)}>{record.name}</button>
    </div>
    <div className={styles.activityDescription}><span className={`${styles.actionBadge} ${styles[`action_${record.action}`]}`}><ActionIcon aria-hidden="true" />{actionLabel}</span><span>{activityDescription(record)}{record.status === "deleted" ? " · Deleted" : ""}</span></div>
    <div className={`${styles.sourceBadge} ${styles[source]}`} title={sourceLabels[source]}>
      {source === "meghvault" ? <MeghVaultLogo compact className={styles.meghVaultLogo} /> : source === "other" ? <Folder aria-hidden="true" /> : <Icon aria-hidden="true" className={styles.sourceLogo} icon={sourceIcons[source]} />}
      <span>{sourceLabels[source]}</span>
    </div>
    <time className={styles.occurredAt} dateTime={record.createdAt}>{recordTime(record.createdAt)}</time>
    <span className={styles.sizeLabel}>{activitySize(record)}</span>
    <div className={styles.rowActions}>
      {available ? <button className={styles.rowActionButton} type="button" onClick={() => onOpen(record)}><Eye aria-hidden="true" /><span>{label}</span></button> : null}
      {available ? <CardActions item={item} source={item.source} isStarred={starred} showSource={false} showStar={false} presentation="inline" onAction={(action) => onAction(action, record)} /> : null}
    </div>
  </div>;
}

export function RecentActivity() {
  const navigateRoute = useNavigate();
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const openDialog = useFilesUi((state) => state.openDialog);
  const closeDialog = useFilesUi((state) => state.closeDialog);
  const dialog = useFilesUi((state) => state.dialog);
  const activeItem = useFilesUi((state) => state.activeItem);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const [source, setSource] = useState<ActivitySource | "all">("all");
  const [time, setTime] = useState<TimeFilter>("all");
  const [search, setSearch] = useState("");
  const [viewMode, changeViewMode] = useListingView("recent");
  const grid = viewMode === "grid";
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [dropdown, setDropdown] = useState<"more" | "source" | "time" | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => setNow(new Date()), 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => {
    if (!dropdown) return;
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(`.${styles.dropdownRoot}`)) setDropdown(null);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [dropdown]);
  const feed = useInfiniteQuery({
    queryKey: recentQueryKeys.activity,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) => getRecentActivities(pageParam, signal),
    getNextPageParam: (last) => last.page * last.limit < last.totalCount ? last.page + 1 : undefined,
    staleTime: 30_000,
  });
  const stars = useQuery({ queryKey: fileQueryKeys.starredIds, queryFn: ({ signal }) => getStarredIds(signal), staleTime: 30_000 });
  const starredIds = useMemo(() => new Set(stars.data ?? []), [stars.data]);
  const records = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages.flatMap((page) => page.activities) ?? []).filter((record) => {
      if (seen.has(record.resourceId)) return false;
      seen.add(record.resourceId);
      return true;
    });
  }, [feed.data]);
  const stats = [
    { id: "opened", value: now ? records.filter((record) => record.action === "view" && timeBucket(new Date(record.createdAt), now) === "today").length : 0, label: "Opened today", icon: Eye, tone: "blue" },
    { id: "uploaded", value: now ? records.filter((record) => record.action === "upload" && timeBucket(new Date(record.createdAt), now) === "today").length : 0, label: "Uploaded today", icon: FileUp, tone: "green" },
    { id: "actions", value: records.length, label: "Items active in 24 hours", icon: ActivityIcon, tone: "purple" },
  ];
  const visible = useMemo(() => records.filter((record) => {
    const q = search.trim().toLocaleLowerCase();
    return (filter === "all" || record.action === filter) && (source === "all" || activitySource(record.source) === source)
      && (time === "all" || (now !== null && timeBucket(new Date(record.createdAt), now) === time))
      && (!q || [record.name, activityDescription(record), sourceLabels[activitySource(record.source)]].some((value) => value.toLocaleLowerCase().includes(q)));
  }), [records, filter, source, time, search, now]);
  const groups = now ? groupActivities(visible, now) : [];
  const mutation = useMutation({
    mutationFn: async ({ work }: { work: () => Promise<unknown>; change: FileChange }) => work(),
    onSettled: (_data, _error, request) => invalidateFileState(queryClient, [], request.change),
    onError: (cause) => { const message = cause instanceof Error ? cause.message : "Please try again."; setActionError(message); showError({ title: "Action failed", message }); },
  });
  const clear = useMutation({
    mutationFn: clearRecentActivities,
    onSuccess: async () => {
      setConfirmClear(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: recentQueryKeys.all }),
        queryClient.invalidateQueries({ queryKey: homeQueryKeys.summary }),
      ]);
      showSuccess({ title: "Activity cleared", message: "Your recent activity history is empty." });
    },
    onError: (cause) => showError({ title: "Could not clear activity", message: cause instanceof Error ? cause.message : "Please try again." }),
  });

  function navigate(id: string | null) { closeDialog(); navigateRoute(id ? `/directory/${encodeURIComponent(id)}` : "/directory"); }
  function open(record: RecentActivityRecord) {
    if (record.status !== "active") return;
    if (record.resourceType === "directory") navigate(record.resourceId);
    else openDialog("preview", asDirectoryItem(record));
  }
  function run(work: () => Promise<unknown>, message: string, after?: () => void, change: FileChange = "content") {
    setActionError(null);
    mutation.mutate({ work, change }, { onSuccess: () => {
      after?.();
      showSuccess({ title: "Done", message });
    } });
  }
  function itemAction(action: ItemAction, record: RecentActivityRecord) {
    const item = asDirectoryItem(record);
    if (action === "preview") open(record);
    else if (action === "download") run(() => downloadItem(item), `${item.name} downloaded.`, undefined, "activity");
    else if (action === "star") run(() => toggleStar(item), "Starred items updated.", undefined, "star");
    else if (action === "trash") openDialog("trash", item);
    else if (action === "color") openDialog("folder-color", item);
    else if (action === "share" || action === "rename" || action === "move" || action === "details") openDialog(action, item);
  }
  function dialogAction(action: ItemAction, item: DirectoryItem) {
    if (action === "download") run(() => downloadItem(item), `${item.name} downloaded.`, undefined, "activity");
    else if (action === "star") run(() => toggleStar(item), "Starred items updated.", undefined, "star");
    else if (action === "preview" || action === "share" || action === "move" || action === "rename" || action === "details") openDialog(action, item);
  }
  function toggleGroup(id: string) { setCollapsed((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); }

  return <section className={styles.section} aria-label="Recent activity">
    <div className={styles.statsGrid} aria-label="Activity summary">{stats.map((stat) => <article key={stat.id} className={`${styles.statCard} ${styles[stat.tone]}`} data-radius-surface="card"><span className={styles.statIcon}><stat.icon aria-hidden="true" /></span><div className={styles.statCopy}><strong>{stat.value}</strong><span>{stat.label}</span></div></article>)}</div>
    <div className={styles.toolbar} data-radius-surface="panel" aria-label="Activity filters">
      <div className={styles.filterGroup} role="group" aria-label="Activity type">{primaryFilters.map(({ id, label, icon: FilterIcon }) => <button key={id} className={`${styles.filterButton} ${filter === id ? styles.filterActive : ""}`} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}><FilterIcon aria-hidden="true" />{label}</button>)}
        <div className={styles.dropdownRoot}><button className={`${styles.moreFilterButton} ${moreFilters.some(({ id }) => id === filter) ? styles.filterActive : ""}`} type="button" aria-expanded={dropdown === "more"} aria-pressed={moreFilters.some(({ id }) => id === filter)} onClick={() => setDropdown(dropdown === "more" ? null : "more")}><MoreHorizontal aria-hidden="true" />More<ChevronDown aria-hidden="true" /></button>{dropdown === "more" ? <div className={styles.dropdownMenu} data-overlay-surface="">{moreFilters.map((option) => <button key={option.id} className={filter === option.id ? styles.optionActive : ""} type="button" onClick={() => { setFilter(option.id); setDropdown(null); }}>{option.label}</button>)}</div> : null}</div>
      </div>
      <label className={styles.searchField}><Search aria-hidden="true" /><span className={styles.visuallyHidden}>Search activity</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search activity..." type="search" /></label>
      <div className={styles.dropdownRoot}><button className={styles.selectButton} type="button" aria-expanded={dropdown === "source"} onClick={() => setDropdown(dropdown === "source" ? null : "source")}>{source === "all" ? "All Sources" : sourceLabels[source]}<ChevronDown aria-hidden="true" /></button>{dropdown === "source" ? <div className={styles.dropdownMenu} data-overlay-surface="">{(["all", "meghvault", "google-drive", "google-photos", "github", "other"] as const).map((option) => <button key={option} type="button" className={source === option ? styles.optionActive : ""} onClick={() => { setSource(option); setDropdown(null); }}>{option === "all" ? "All Sources" : sourceLabels[option]}</button>)}</div> : null}</div>
      <div className={styles.dropdownRoot}><button className={styles.selectButton} type="button" aria-expanded={dropdown === "time"} onClick={() => setDropdown(dropdown === "time" ? null : "time")}>{time === "all" ? "Last 24 hours" : time === "today" ? "Today" : "Yesterday"}<ChevronDown aria-hidden="true" /></button>{dropdown === "time" ? <div className={styles.dropdownMenu} data-overlay-surface="">{(["all", "today", "yesterday"] as const).map((option) => <button key={option} type="button" className={time === option ? styles.optionActive : ""} onClick={() => { setTime(option); setDropdown(null); }}>{option === "all" ? "Last 24 hours" : option === "today" ? "Today" : "Yesterday"}</button>)}</div> : null}</div>
      <div className={styles.viewButtons} role="group" aria-label="View mode"><button className={!grid ? styles.viewButtonActive : styles.viewButton} type="button" aria-label="List view" aria-pressed={!grid} onClick={() => changeViewMode("list")}><List /></button><button className={grid ? styles.viewButtonActive : styles.viewButton} type="button" aria-label="Grid view" aria-pressed={grid} onClick={() => changeViewMode("grid")}><Grid2X2 /></button></div>
      {records.length ? <button className={styles.clearButton} type="button" onClick={() => setConfirmClear(true)}><Trash2 aria-hidden="true" />Clear activity</button> : null}
    </div>
    <div className={`${styles.activitySurface} ${grid ? styles.gridSurface : styles.listSurface}`} data-radius-surface={!grid ? "card" : undefined}>
      {feed.isPending ? <p className={styles.emptyState} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Loading recent activity…</p> : null}
      {feed.isError ? <div className={styles.emptyState} role="alert"><p>{feed.error.message}</p><button type="button" onClick={() => void feed.refetch()}>Try again</button></div> : null}
      {feed.isSuccess && !groups.length ? <p className={styles.emptyState}>{records.length ? "No activity matches these filters." : "No recent activity. Files and folders you use in the last 24 hours will appear here."}</p> : null}
      {!grid && groups.length ? <div className={styles.tableHeader} aria-hidden="true"><span>Name</span><span>Activity</span><span>Source</span><span>Last activity</span><span>Size</span><span>Actions</span></div> : null}
      {groups.map((group) => <section className={styles.activityGroup} key={group.id} aria-labelledby={`${group.id}-activity-title`}><button className={styles.groupHeader} type="button" aria-expanded={!collapsed.has(group.id)} onClick={() => toggleGroup(group.id)}><span className={styles.groupIcon}><CalendarDays aria-hidden="true" /></span><h2 id={`${group.id}-activity-title`}>{group.label}</h2><span className={styles.groupCount}>{group.items.length}</span><ChevronDown className={`${styles.groupChevron} ${collapsed.has(group.id) ? styles.chevronClosed : ""}`} aria-hidden="true" /></button>{!collapsed.has(group.id) ? <div className={`${styles.activityRows} ${grid ? styles.gridRows : ""}`}>{group.items.map((record) => <ActivityRow key={record.id} record={record} grid={grid} starred={starredIds.has(record.resourceId)} onOpen={open} onAction={itemAction} />)}</div> : null}</section>)}
      {feed.hasNextPage ? <div className={styles.loadMore}><button type="button" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>{feed.isFetchingNextPage ? "Loading…" : "Load more activity"}</button></div> : null}
    </div>
    {confirmClear ? <div className={styles.confirmBackdrop}><section className={styles.confirmPanel} role="alertdialog" aria-modal="true" aria-labelledby="clear-recent-title"><h2 id="clear-recent-title">Clear recent activity?</h2><p>This removes your activity history. Your files and folders stay where they are.</p><div><button type="button" onClick={() => setConfirmClear(false)} disabled={clear.isPending}>Cancel</button><button type="button" onClick={() => clear.mutate()} disabled={clear.isPending}>{clear.isPending ? "Clearing…" : "Clear activity"}</button></div></section></div> : null}
    {dialog ? <FilesDialogs key={dialog + (activeItem?.id ?? "")} parentId={activeItem?.parentId ?? null} selected={[]} starredIds={starredIds} busy={mutation.isPending} error={actionError}
      onCreate={(name) => run(() => createFolder(name, activeItem?.parentId ?? null), `Folder “${name}” created.`, closeDialog)}
      onRename={(item, name) => run(() => renameItem(item, name), `Renamed to “${name}”.`, closeDialog, "metadata")}
      onMove={(items, targetId) => run(() => moveItems(items, targetId), "Item moved.", closeDialog)}
      onTrash={(items) => run(async () => { for (const item of items) await moveToTrash(item); }, "Moved to Trash.", closeDialog)}
      onUpdateFolderColor={(folder, color: FolderColor) => run(() => updateFolderColor(folder.id, color), `Folder color changed to ${folderColorLabels[color]}.`, closeDialog, "metadata")}
      onNavigate={navigate} onItemAction={dialogAction}
    /> : null}
  </section>;
}
