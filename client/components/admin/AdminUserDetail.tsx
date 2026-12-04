
import { invalidateFileState } from "@/lib/files/invalidate-file-state";

import { RenameInput } from "@/components/files/RenameInput";


import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity, ArrowLeft, ArrowUpDown, CalendarDays, ChevronRight, FileImage,
  Download, FileStack, FileText, Film, Folder, Grid2X2, House, Info, List, Pencil, Search, Trash2, X,
} from "lucide-react";
import { FileIcon } from "react-file-icon";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { formatModifiedAt } from "@/components/files/file-format";
import type { DirectoryItem } from "@/components/files/files.types";
import { CollaboratorAvatar } from "@/components/recent/CollaboratorAvatar";
import { SourceBadge } from "@/components/files/SourceBadge";
import { ThemeSelect } from "@/components/ui/ThemeSelect";
import { ColorfulFolderIcon } from "@/components/files/ColorfulFolderIcon";
import { createAdminFolder, uploadAdminFile } from "@/lib/api/admin";
import { downloadItem, permanentlyDeleteItem, renameItem, validateName } from "@/lib/api/files";
import { useFileAccessUrl } from "@/lib/hooks/use-file-access-url";
import type { AdminUser } from "./admin.types";
import { formatStorage } from "./admin.utils";
import { AdminStorageActions } from "./AdminStorageActions";
import styles from "./AdminUserDetail.module.css";

type Filter = "all" | "documents" | "images" | "videos" | "folders";
type Sort = "modified-desc" | "modified-asc" | "name-asc" | "name-desc";
type View = "list" | "grid";
type Breadcrumb = { id: string; name: string };
type AdminUserDetailProps = {
  user: AdminUser;
  items: readonly DirectoryItem[];
  currentDirectoryName: string;
  currentDirectoryId: string;
  breadcrumbs: readonly Breadcrumb[];
  onOpenDirectory: (directoryId: string) => void;
};

const filters = [
  { value: "all", label: "All Items", Icon: FileStack },
  { value: "documents", label: "Documents", Icon: FileText },
  { value: "images", label: "Images", Icon: FileImage },
  { value: "videos", label: "Videos", Icon: Film },
  { value: "folders", label: "Folders", Icon: Folder },
] as const;
const sortOptions: readonly { value: Sort; label: string }[] = [
  { value: "modified-desc", label: "Date Modified" },
  { value: "modified-asc", label: "Oldest First" },
  { value: "name-asc", label: "Name A to Z" },
  { value: "name-desc", label: "Name Z to A" },
];
const storageViewPreferenceKey = "meghvault:admin-user-storage:view:v1";
const storageViewChangedEvent = "meghvault:admin-user-storage-view-changed";

function readStorageView(): View | null {
  try {
    const savedView = window.localStorage.getItem(storageViewPreferenceKey);
    return savedView === "grid" || savedView === "list" ? savedView : null;
  } catch {
    return null;
  }
}

function subscribeStorageView(listener: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === storageViewPreferenceKey) listener(); };
  window.addEventListener("storage", onStorage);
  window.addEventListener(storageViewChangedEvent, listener);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(storageViewChangedEvent, listener);
  };
}

function fileCategory(item: DirectoryItem): Filter | "other" {
  if (item.kind === "folder") return "folders";
  const extension = item.name.split(".").at(-1)?.toLowerCase();
  if (["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(extension ?? "")) return "images";
  if (["mp4", "mov", "webm", "avi", "mkv"].includes(extension ?? "")) return "videos";
  if (["pdf", "doc", "docx", "txt", "md", "ppt", "pptx", "xls", "xlsx"].includes(extension ?? "")) return "documents";
  return "other";
}

function typeLabel(item: DirectoryItem) {
  if (item.kind === "folder") return "Folder";
  const extension = item.name.split(".").at(-1)?.toLowerCase() ?? "";
  return ({ pdf: "PDF", doc: "Document", docx: "Document", png: "Image", jpg: "Image", jpeg: "Image", mp4: "Video", mov: "Video", zip: "Archive", pptx: "Presentation", xlsx: "Spreadsheet" } as Record<string, string>)[extension] ?? (extension.toUpperCase() || "File");
}

function AssetIcon({ item, size = 32 }: { item: DirectoryItem; size?: number }) {
  return item.kind === "folder"
    ? <ColorfulFolderIcon className={styles.folderIcon} color={item.color} size={size} />
    : <span className={styles.fileIcon} aria-hidden="true"><FileIcon {...getFileTypeIcon(item.name)} /></span>;
}

function AdminImagePreview({ url, name }: { url: string; name: string }) {
  // Authenticated files are served from the API and cannot use the public image optimizer.
  return <img src={url} alt={name} />;
}

function joinedLabel(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Date unavailable";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" }).format(new Date(value));
}

type ItemAction = { kind: "rename" | "delete" | "download" | "create" | "upload"; item?: DirectoryItem; name?: string; file?: File };

export function AdminUserDetail({ user, items, currentDirectoryName, currentDirectoryId, breadcrumbs, onOpenDirectory }: AdminUserDetailProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("modified-desc");
  const [query, setQuery] = useState("");
  const [fallbackView, setFallbackView] = useState<View>("list");
  const persistedView = useSyncExternalStore(subscribeStorageView, readStorageView, () => null);
  const view = persistedView ?? fallbackView;
  const [dialog, setDialog] = useState<"preview" | "details" | "rename" | "delete" | "create" | null>(null);
  const [activeItem, setActiveItem] = useState<DirectoryItem | null>(null);
  const [draftName, setDraftName] = useState("");
  const [actionError, setActionError] = useState("");
  const dialogPanel = useRef<HTMLElement>(null);
  const queryClient = useQueryClient();
  const action = useMutation({
    mutationFn: async (input: ItemAction) => {
      if (input.kind === "create") return createAdminFolder(user.id, currentDirectoryId, validateName(input.name ?? ""));
      if (input.kind === "upload" && input.file) { validateName(input.file.name); return uploadAdminFile(user.id, currentDirectoryId, input.file); }
      if (!input.item) throw new Error("Select an item first.");
      if (input.kind === "rename") return renameItem(input.item, validateName(input.name ?? ""));
      if (input.kind === "delete") return permanentlyDeleteItem(input.item);
      return downloadItem(input.item);
    },
    onSuccess: (_, input) => {
      if (input.kind === "download") return;
      setDialog(null);
      setActionError("");
    },
    onError: (error) => setActionError(error instanceof Error ? error.message : "The action failed. Please try again."),
    onSettled: (_result, _error, input) => invalidateFileState(queryClient, [],
      input.kind === "download" ? "activity" : input.kind === "rename" ? "metadata" : "content"),
  });
  const openDialog = (next: typeof dialog, item: DirectoryItem | null = null) => {
    setActiveItem(item);
    setDraftName(item?.name ?? "");
    setActionError("");
    setDialog(next);
  };
  const access = useFileAccessUrl(activeItem?.kind === "file" ? activeItem.id : undefined, dialog === "preview");
  const previewUrl = access.data || "";
  const previewExtension = activeItem?.name.split(".").at(-1)?.toLowerCase() ?? "";
  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog !== "create" && dialog !== "rename") dialogPanel.current?.querySelector<HTMLElement>("button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setDialog(null); return; }
      if (event.key !== "Tab" || !dialogPanel.current) return;
      const focusable = [...dialogPanel.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), iframe')];
      if (!focusable.length) return;
      const first = focusable[0], last = focusable.at(-1)!;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previous?.focus(); };
  }, [dialog]);
  const changeView = (nextView: View) => {
    setFallbackView(nextView);
    try {
      window.localStorage.setItem(storageViewPreferenceKey, nextView);
      window.dispatchEvent(new Event(storageViewChangedEvent));
    } catch {
      // Keep the selected view usable when browser storage is unavailable.
    }
  };
  const files = items.filter((item) => item.kind === "file").length;
  const folders = items.length - files;
  const visibleItems = useMemo(() => items
    .filter((item) => (filter === "all" || fileCategory(item) === filter) && item.name.toLowerCase().includes(query.trim().toLowerCase()))
    .toSorted((first, second) => {
      if (sort.startsWith("name")) {
        const order = first.name.localeCompare(second.name);
        return sort === "name-asc" ? order : -order;
      }
      const firstTime = Date.parse(first.modifiedAt);
      const secondTime = Date.parse(second.modifiedAt);
      const order = (Number.isFinite(firstTime) ? firstTime : 0) - (Number.isFinite(secondTime) ? secondTime : 0);
      return sort === "modified-asc" ? order : -order;
    }), [items, filter, query, sort]);

  return <div className={styles.page}>
    <nav className={styles.breadcrumbs} aria-label="Breadcrumb">
      <Link to="/" aria-label="Home"><House /></Link><ChevronRight aria-hidden="true" />
      <Link to="/admin">Admin</Link><ChevronRight aria-hidden="true" />
      <Link to="/admin#user-management">Users</Link><ChevronRight aria-hidden="true" />
      <Link to={`/admin/users/${encodeURIComponent(user.id)}`}>{user.name}</Link>
      {breadcrumbs.map((crumb, index) => <span className={styles.crumb} key={`${crumb.id}-${index}`}>
        <ChevronRight aria-hidden="true" />
        {index === breadcrumbs.length - 1
          ? <span aria-current="page">{crumb.name === "root" ? "Files" : crumb.name}</span>
          : <button type="button" onClick={() => onOpenDirectory(crumb.id)}>{crumb.name === "root" ? "Files" : crumb.name}</button>}
      </span>)}
    </nav>

    <section className={styles.profileCard} data-radius-surface="panel" data-glass-hover="none" aria-labelledby="admin-user-name">
      <Link className={styles.backButton} to="/admin#user-management" aria-label="Back to users"><ArrowLeft /></Link>
      <span className={styles.profileAvatar}><CollaboratorAvatar person={{ ...user, avatarUrl: user.avatarUrl ?? undefined }} /><i className={user.status === "active" ? styles.online : styles.offline} aria-label={user.status === "active" ? "Active session" : "Logged out"} /></span>
      <div className={styles.profileCopy}>
        <div className={styles.profileTitle}><h1 id="admin-user-name">{user.name}</h1><span className={styles.roleBadge}>{user.role === "admin" ? "Admin" : "User"}</span></div>
        <p>{user.email}</p>
        <div className={styles.profileMeta}>
          <span><CalendarDays aria-hidden="true" />Joined {joinedLabel(user.createdAt)}</span>
          <span><Activity aria-hidden="true" />{user.status === "active" ? "Active session" : "Logged out"}</span>
        </div>
      </div>
    </section>

    <section className={styles.stats} aria-label={`${user.name} current folder contents`}>
      <article className={styles.statCard} data-radius-surface="card" data-glass-hover="none">
        <span className={styles.statIcon}><FileText aria-hidden="true" /></span>
        <div className={styles.statCopy}><p>Files here</p><strong>{files.toLocaleString("en-US")}</strong><small>In {currentDirectoryName}</small></div>
        <span className={styles.statBars} aria-hidden="true"><i /><i /><i /><i /></span>
      </article>
      <article className={styles.statCard} data-radius-surface="card" data-glass-hover="none">
        <span className={styles.statIcon}><Folder aria-hidden="true" /></span>
        <div className={styles.statCopy}><p>Folders here</p><strong>{folders.toLocaleString("en-US")}</strong><small>In {currentDirectoryName}</small></div>
        <span className={styles.statBars} aria-hidden="true"><i /><i /><i /><i /></span>
      </article>
      <article className={styles.statCard} data-radius-surface="card" data-glass-hover="none">
        <span className={styles.statIcon}><FileStack aria-hidden="true" /></span>
        <div className={styles.statCopy}><p>Items here</p><strong>{items.length.toLocaleString("en-US")}</strong><small>Current folder</small></div>
        <span className={styles.statBars} aria-hidden="true"><i /><i /><i /><i /></span>
      </article>
    </section>

    <section className={styles.browser} aria-label={`${user.name} files`}>
      <div className={styles.storageActionsRow}>
        <AdminStorageActions
          disabled={action.isPending}
          onCreateFolder={() => openDialog("create")}
          onUploadFile={(file) => { setActionError(""); action.mutate({ kind: "upload", file }); }}
          wrapperClassName={styles.storageActions}
          buttonClassName={styles.toolbarAction}
          inputClassName={styles.srOnly}
        />
      </div>
      <div className={styles.toolbar} data-radius-surface="card" data-glass-hover="none">
        <div className={styles.filters} role="group" aria-label="File type">
          {filters.map(({ value, label, Icon }) => <button key={value} type="button" className={filter === value ? styles.activeFilter : ""} aria-pressed={filter === value} onClick={() => setFilter(value)}><Icon aria-hidden="true" />{label}</button>)}
        </div>
        <label className={styles.search}><Search aria-hidden="true" /><span className={styles.srOnly}>Search files and folders</span><input type="search" placeholder="Search files and folders…" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
        <div className={styles.viewToggle} role="group" aria-label="View">
          <button type="button" aria-label="List view" aria-pressed={view === "list"} className={view === "list" ? styles.viewActive : ""} onClick={() => changeView("list")}><List /></button>
          <button type="button" aria-label="Grid view" aria-pressed={view === "grid"} className={view === "grid" ? styles.viewActive : ""} onClick={() => changeView("grid")}><Grid2X2 /></button>
        </div>
        <div className={styles.sort}><ArrowUpDown aria-hidden="true" /><ThemeSelect label="Sort files" value={sort} options={sortOptions} onChange={setSort} /></div>
      </div>
      {actionError && !dialog ? <p className={styles.actionError} role="alert">{actionError}</p> : null}

      {view === "list" ? <div className={styles.tableWrap} data-radius-surface="card" data-glass-hover="none" data-glass-appearance="flat">
        <table className={styles.table}><caption className={styles.srOnly}>{user.name}&apos;s files in {currentDirectoryName}</caption><thead><tr>
          <th scope="col">Name</th><th scope="col">Type</th><th scope="col">Size</th><th scope="col">Last Modified</th><th scope="col" className={styles.actionsHeading}>Actions</th>
        </tr></thead><tbody>{visibleItems.map((item) => <tr key={item.id}>
          <td><div className={styles.assetName}><button className={styles.openFolderButton} type="button" onClick={() => item.kind === "folder" ? onOpenDirectory(item.id) : openDialog("preview", item)}><AssetIcon item={item} /><strong>{item.name}</strong></button></div></td>
          <td>{typeLabel(item)}</td><td>{item.sizeBytes !== undefined ? formatStorage(item.sizeBytes) : "—"}</td>
          <td><time dateTime={item.modifiedAt || undefined}>{formatModifiedAt(item.modifiedAt)}</time></td>
          <td><div className={styles.rowActions}><button type="button" title="Details" aria-label={`Details for ${item.name}`} onClick={() => openDialog("details", item)}><Info /></button><button type="button" title="Download" aria-label={`Download ${item.name}`} disabled={action.isPending} onClick={() => action.mutate({ kind: "download", item })}><Download /></button><button type="button" title="Rename" aria-label={`Rename ${item.name}`} onClick={() => openDialog("rename", item)}><Pencil /></button><button type="button" title="Delete permanently" aria-label={`Delete ${item.name} permanently`} onClick={() => openDialog("delete", item)}><Trash2 /></button></div></td>
        </tr>)}</tbody></table>
        {!visibleItems.length ? <div className={styles.emptyState} role="status"><Folder aria-hidden="true" /><strong>No matching items</strong><span>Try another name or file type.</span></div> : null}
      </div> : visibleItems.length ? <div className={styles.grid}>
        {visibleItems.map((item) => <article className={styles.gridItem} data-radius-surface="card" key={item.id}>
          <AssetIcon item={item} size={34} />
          <div className={styles.rowActions}>
            <button type="button" title="Details" aria-label={`Details for ${item.name}`} onClick={() => openDialog("details", item)}><Info /></button>
            <button type="button" title="Download" aria-label={`Download ${item.name}`} disabled={action.isPending} onClick={() => action.mutate({ kind: "download", item })}><Download /></button>
            <button type="button" title="Rename" aria-label={`Rename ${item.name}`} onClick={() => openDialog("rename", item)}><Pencil /></button>
            <button type="button" title="Delete permanently" aria-label={`Delete ${item.name} permanently`} onClick={() => openDialog("delete", item)}><Trash2 /></button>
          </div>
          <button className={styles.gridItemName} type="button" onClick={() => item.kind === "folder" ? onOpenDirectory(item.id) : openDialog("preview", item)}>{item.name}</button>
          <span className={styles.gridTypeBadge}>{typeLabel(item)}</span>
          <p className={styles.gridDescription}>{item.kind === "folder"
            ? item.itemCount === undefined ? "Item count unavailable" : `${item.itemCount.toLocaleString("en-US")} ${item.itemCount === 1 ? "item" : "items"} in this folder`
            : `${typeLabel(item)} file`}</p>
          <div className={styles.gridSource}><SourceBadge source={item.source} /></div>
          <time className={styles.gridDate} dateTime={item.modifiedAt || undefined}>{formatModifiedAt(item.modifiedAt)}</time>
          <span className={styles.gridSize}>{item.sizeBytes === undefined ? "—" : formatStorage(item.sizeBytes)}</span>
        </article>)}
      </div> : <div className={styles.emptyState} data-radius-surface="card" role="status"><Folder aria-hidden="true" /><strong>No matching items</strong><span>Try another name or file type.</span></div>}
    </section>
    {dialog ? <div className={styles.dialogBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}><section ref={dialogPanel} className={`${styles.dialogPanel} ${dialog === "preview" ? styles.previewDialogPanel : ""}`} role="dialog" aria-modal="true" aria-label={dialog === "create" ? "New folder" : dialog === "delete" ? "Delete permanently" : dialog === "details" ? "Item details" : activeItem?.name ?? "Preview"}>
      <header><h2>{dialog === "create" ? "New folder" : dialog === "delete" ? "Delete permanently" : dialog === "details" ? "Item details" : activeItem?.name ?? "Preview"}</h2><button type="button" aria-label="Close dialog" onClick={() => setDialog(null)}><X /></button></header>
      {actionError ? <p className={styles.actionError} role="alert">{actionError}</p> : null}
      {(dialog === "create" || dialog === "rename") ? <form onSubmit={(event) => { event.preventDefault(); action.mutate({ kind: dialog, item: activeItem ?? undefined, name: draftName }); }}><label htmlFor="admin-item-name">{dialog === "create" ? "Folder name" : "New name"}</label>{dialog === "rename" && activeItem ? <RenameInput id="admin-item-name" originalName={activeItem.name} kind={activeItem.kind} value={draftName} onChange={setDraftName} disabled={action.isPending} /> : <input id="admin-item-name" autoFocus maxLength={255} value={draftName} onChange={(event) => setDraftName(event.target.value)} required />}<footer><button type="button" onClick={() => setDialog(null)}>Cancel</button><button type="submit" disabled={action.isPending || !draftName.trim()}>{action.isPending ? "Saving…" : dialog === "create" ? "Create folder" : "Save name"}</button></footer></form> : null}
      {dialog === "delete" && activeItem ? <div className={styles.dialogBody}><p>Permanently delete “{activeItem.name}”{activeItem.kind === "folder" ? " and everything inside it" : ""}? This cannot be undone.</p><footer><button type="button" onClick={() => setDialog(null)}>Cancel</button><button className={styles.deleteConfirm} type="button" disabled={action.isPending} onClick={() => action.mutate({ kind: "delete", item: activeItem })}>{action.isPending ? "Deleting…" : "Delete permanently"}</button></footer></div> : null}
      {dialog === "details" && activeItem ? <dl className={styles.detailsGrid}><div><dt>Name</dt><dd>{activeItem.name}</dd></div><div><dt>Type</dt><dd>{typeLabel(activeItem)}</dd></div><div><dt>Size</dt><dd>{activeItem.sizeBytes === undefined ? "Unavailable" : formatStorage(activeItem.sizeBytes)}</dd></div><div><dt>Last modified</dt><dd>{formatModifiedAt(activeItem.modifiedAt)}</dd></div></dl> : null}
      {dialog === "preview" && activeItem?.kind === "file" ? <div className={styles.previewBody}>{access.isPending ? <p role="status">Loading preview…</p> : null}{access.isError ? <p role="alert">Could not load this preview.</p> : null}{previewUrl ? <>{["png", "jpg", "jpeg", "gif", "webp", "svg", "avif"].includes(previewExtension) ? <AdminImagePreview url={previewUrl} name={activeItem.name} /> : ["mp4", "webm", "mov"].includes(previewExtension) ? <video src={previewUrl} controls /> : ["pdf", "txt", "md", "json"].includes(previewExtension) ? <iframe src={previewUrl} title={activeItem.name} sandbox="allow-same-origin" /> : <p>Preview is unavailable for this file type. You can download it.</p>}</> : null}<button type="button" disabled={action.isPending} onClick={() => action.mutate({ kind: "download", item: activeItem })}><Download />Download</button></div> : null}
    </section></div> : null}
  </div>;
}
