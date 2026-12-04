
import { invalidateFileState } from "@/lib/files/invalidate-file-state";

import { RenameInput } from "@/components/files/RenameInput";

import { formatFileSize as formatBytes } from "@/components/files/file-format";
import type { ByteSize } from "@/components/files/files.types";
import { FileIcon } from "react-file-icon";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  File,
  Folder,
  FolderDown,
  FolderOpen,
  Grid2X2,
  HardDriveDownload,
  Info,
  KeyRound,
  List,
  LoaderCircle,
  LockKeyhole,
  MoreHorizontal,
  Pencil,
  Search,
  ShieldCheck,
  UsersRound,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CollaboratorAvatar } from "@/components/recent/CollaboratorAvatar";
import {
  downloadSharedFile,
  downloadSharedFolder,
  getSharedDirectoryContents,
  getSharedPreviewBlob,
  getSharedWithMe,
  importSharedAsset,
  renameSharedAsset,
  SharedRequestError,
  unlockSharedAsset,
  type SharedAsset,
} from "@/lib/api/shared";
import { sharedQueryKeys } from "@/lib/query-keys";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { useSharedUiStore } from "@/stores/shared-ui.store";
import { useToastStore } from "@/stores/toast.store";
import type { ShareFilter, SortOrder } from "./shared-content.data";
import styles from "./SharedContent.module.css";

type SharedAction = "open" | "preview" | "download" | "import";
type UnlockAction = SharedAction | "rename";
type FolderLevel = { item: SharedAsset; ticket?: string; accessScope: string };
type UnlockTarget = { item: SharedAsset; action: UnlockAction; shareToken?: string | null };
type RenameTarget = { item: SharedAsset; name: string; ticket?: string };
type PreviewTarget = { item: SharedAsset; ticket?: string; requestId: string };
type DetailTarget = SharedAsset;
type PreviewObject = { key: string; url: string };
type PreviewFailure = { key: string; message: string };
const EMPTY_SHARED_ITEMS: SharedAsset[] = [];

const filters: readonly { id: ShareFilter; label: string; icon: typeof List }[] = [
  { id: "all", label: "All items", icon: List },
  { id: "files", label: "Files", icon: File },
  { id: "folders", label: "Folders", icon: Folder },
  { id: "editable", label: "Can edit", icon: Pencil },
];
const sortOptions: readonly { id: SortOrder; label: string }[] = [
  { id: "recent", label: "Most recent" },
  { id: "oldest", label: "Oldest first" },
  { id: "name-asc", label: "Name (A–Z)" },
  { id: "name-desc", label: "Name (Z–A)" },
];

function matchesFilter(item: SharedAsset, filter: ShareFilter) {
  if (filter === "all") return true;
  if (filter === "files") return item.kind === "file";
  if (filter === "folders") return item.kind === "folder";
  return item.role === "collaborator";
}

function itemType(item: SharedAsset) {
  if (item.kind === "folder") return "Folder";
  const extension = item.name.split(".").pop();
  return extension && extension !== item.name ? `${extension.toUpperCase()} file` : "File";
}

function formatDate(value: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatRelativeDate(value: string) {
  if (!value) return "Date unavailable";
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return "Date unavailable";
  const difference = timestamp - Date.now();
  const absolute = Math.abs(difference);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000_000],
    ["month", 2_592_000_000],
    ["week", 604_800_000],
    ["day", 86_400_000],
    ["hour", 3_600_000],
    ["minute", 60_000],
  ];
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const [unit, size] = units.find(([, unitSize]) => absolute >= unitSize) ?? ["minute", 60_000];
  return formatter.format(Math.round(difference / size), unit);
}

function formatFileSize(size: ByteSize) {
  return formatBytes(size);
}

function stableFolderColor(id: string) {
  const colors = [styles.blueFolder, styles.violetFolder, styles.greenFolder, styles.pinkFolder, styles.amberFolder, styles.indigoFolder];
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return colors[hash % colors.length];
}

function SharedGlyph({ item }: { item: SharedAsset }) {
  if (item.kind === "folder") return <Folder className={styles.folderIcon} aria-hidden="true" />;
  return <FileIcon {...getFileTypeIcon(item.name)} />;
}

function SharedOwner({ item, compact = false }: { item: SharedAsset; compact?: boolean }) {
  const person = { id: item.owner.id || item.id, name: item.owner.name || "Owner", avatarUrl: item.owner.avatar ?? undefined };
  return (
    <div className={`${styles.ownerCell} ${compact ? styles.ownerCompact : ""}`} title={item.owner.email || item.owner.name}>
      <CollaboratorAvatar className={styles.ownerAvatar} person={person} />
      <span>{item.owner.name || "Owner"}</span>
    </div>
  );
}

function ItemMenu({
  item,
  onAction,
  onRename,
  onDetails,
  canRename,
}: {
  item: SharedAsset;
  onAction: (action: SharedAction, item: SharedAsset) => void;
  onRename: (item: SharedAsset) => void;
  onDetails: (item: SharedAsset) => void;
  canRename: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) setIsOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const run = (action: SharedAction) => {
    setIsOpen(false);
    onAction(action, item);
  };

  return (
    <div className={styles.actionMenuWrap} ref={ref}>
      <button className={styles.moreButton} type="button" aria-label={`More options for ${item.name}`} aria-expanded={isOpen} onClick={() => setIsOpen((open) => !open)}>
        <MoreHorizontal aria-hidden="true" />
      </button>
      {isOpen ? (
        <div className={styles.actionMenu} role="menu" aria-label={`${item.name} actions`}>
          {item.kind === "folder" ? (
            <button type="button" role="menuitem" onClick={() => run("open")}><FolderOpen />Open folder</button>
          ) : (
            <button type="button" role="menuitem" onClick={() => run("preview")}><Eye />Preview</button>
          )}
          <button type="button" role="menuitem" onClick={() => run("download")}>
            {item.kind === "folder" ? <FolderDown /> : <Download />}
            {item.kind === "folder" ? "Download folder (.zip)" : "Download"}
          </button>
          <button type="button" role="menuitem" onClick={() => run("import")}><HardDriveDownload />Import to My Drive</button>
          {canRename ? <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onRename(item); }}><Pencil />Rename</button> : null}
          <div className={styles.menuDivider} />
          <button type="button" role="menuitem" onClick={() => { setIsOpen(false); onDetails(item); }}><Info />Details &amp; info</button>
        </div>
      ) : null}
    </div>
  );
}

function SharedRow({
  item,
  onAction,
  onRename,
  onDetails,
  canRename,
}: {
  item: SharedAsset;
  onAction: (action: SharedAction, item: SharedAsset) => void;
  onRename: (item: SharedAsset) => void;
  onDetails: (item: SharedAsset) => void;
  canRename: boolean;
}) {
  const folderColorClass = item.kind === "folder" ? stableFolderColor(item.id) : "";
  return (
    <div className={styles.sharedRow}>
      <button className={styles.nameCell} type="button" title={item.name} onClick={() => onAction(item.kind === "folder" ? "open" : "preview", item)}>
        <span className={`${styles.fileIcon} ${item.kind === "folder" ? `${styles.folderGlyph} ${folderColorClass}` : ""}`} aria-hidden="true"><SharedGlyph item={item} /></span>
        <span className={styles.nameCopy}><strong>{item.name}</strong>{item.isPasswordProtected ? <LockKeyhole aria-label="Password protected" /> : null}</span>
      </button>
      <span className={styles.typeLabel}>{itemType(item)}</span>
      <SharedOwner item={item} />
      <span className={`${styles.permissionBadge} ${item.role === "collaborator" ? styles.editor : styles.viewer}`}>
        {item.role === "collaborator" ? <Pencil aria-hidden="true" /> : <Eye aria-hidden="true" />}
        {item.role === "collaborator" ? "Editor" : "Viewer"}
      </span>
      <time className={styles.updatedLabel} dateTime={item.sharedAt} title={formatDate(item.sharedAt)}>{formatRelativeDate(item.sharedAt)}</time>
      <span className={styles.sizeLabel}>{item.kind === "file" ? formatFileSize(item.sizeBytes) : "—"}</span>
      <ItemMenu item={item} onAction={onAction} onRename={onRename} onDetails={onDetails} canRename={canRename} />
    </div>
  );
}

function SharedCard({
  item,
  onAction,
  onRename,
  onDetails,
  canRename,
}: {
  item: SharedAsset;
  onAction: (action: SharedAction, item: SharedAsset) => void;
  onRename: (item: SharedAsset) => void;
  onDetails: (item: SharedAsset) => void;
  canRename: boolean;
}) {
  const folderColorClass = item.kind === "folder" ? stableFolderColor(item.id) : "";
  return (
    <article className={styles.sharedCard} data-radius-surface="card">
      <div className={`${styles.cardPreview} ${item.kind === "folder" ? styles.cardFolderPreview : ""}`}>
        <button type="button" className={styles.cardOpenButton} onClick={() => onAction(item.kind === "folder" ? "open" : "preview", item)} aria-label={`${item.kind === "folder" ? "Open folder" : "Preview"} ${item.name}`}>
          <span className={`${styles.fileIcon} ${item.kind === "folder" ? `${styles.folderGlyph} ${folderColorClass}` : styles.cardFileGlyph}`} aria-hidden="true"><SharedGlyph item={item} /></span>
          {item.isPasswordProtected ? <span className={styles.protectedBadge}><LockKeyhole />Protected</span> : null}
        </button>
        <ItemMenu item={item} onAction={onAction} onRename={onRename} onDetails={onDetails} canRename={canRename} />
      </div>
      <div className={styles.cardBody}>
        <button className={styles.cardName} type="button" title={item.name} onClick={() => onAction(item.kind === "folder" ? "open" : "preview", item)}>{item.name}</button>
        <div className={styles.cardMetadata}><span>{itemType(item)}</span><span aria-hidden="true">•</span><time dateTime={item.sharedAt} title={formatDate(item.sharedAt)}>{formatRelativeDate(item.sharedAt)}</time></div>
        <div className={styles.cardFooter}><SharedOwner item={item} compact /><span className={`${styles.permissionBadge} ${item.role === "collaborator" ? styles.editor : styles.viewer}`}>{item.role === "collaborator" ? "Editor" : "Viewer"}</span></div>
      </div>
    </article>
  );
}

function StatCard({ label, value, detail, icon: Icon, tone }: { label: string; value: number; detail: string; icon: LucideIcon; tone: string }) {
  return (
    <article className={`${styles.statCard} ${styles[tone] ?? ""}`} data-radius-surface="card">
      <span className={styles.statIcon} aria-hidden="true"><Icon /></span>
      <div className={styles.statCopy}><strong>{value}</strong><span className={styles.statLabel}>{label}</span><span className={styles.statDetail}>{detail}</span></div>
    </article>
  );
}

function DialogShell({ title, subtitle, onClose, children, footer, panelClassName }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode; footer?: ReactNode; panelClassName?: string }) {
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape") onClose(); }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className={styles.dialogBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={`${styles.dialogCard}${panelClassName ? ` ${panelClassName}` : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className={styles.dialogHeader}><div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div><button type="button" aria-label="Close dialog" onClick={onClose}><X /></button></header>
        <div className={styles.dialogBody}>{children}</div>
        {footer ? <footer className={styles.dialogFooter}>{footer}</footer> : null}
      </section>
    </div>
  );
}

function previewKind(item: SharedAsset) {
  const name = item.name.toLowerCase();
  if (/\.(png|jpe?g|gif|webp|avif|bmp|svg)$/.test(name)) return "image";
  if (/\.pdf$/.test(name)) return "pdf";
  if (/\.(mp4|webm|mov|m4v|ogv)$/.test(name)) return "video";
  if (/\.(mp3|wav|ogg|m4a|flac)$/.test(name)) return "audio";
  return "unsupported";
}

function SharedPreviewContent({ target, url, error }: { target: PreviewTarget; url: string | null; error: string | null }) {
  const kind = previewKind(target.item);
  if (error) {
    return <div className={styles.previewUnsupported}><strong>Preview unavailable</strong><span>{error}</span></div>;
  }
  if (kind === "unsupported") {
    return <div className={styles.previewUnsupported}><File /><strong>No preview for this format</strong><span>Download the file to open it on your device.</span></div>;
  }
  if (!url) {
    return <div className={styles.previewUnsupported}><LoaderCircle className={styles.spinner} /><strong>Loading preview</strong></div>;
  }
  if (kind === "image") {
    return (
      // Render the authenticated preview through its temporary blob URL.
      <img src={url} alt={target.item.name} />
    );
  }
  if (kind === "video") return <video controls src={url} />;
  if (kind === "audio") return <audio controls src={url} />;
  return <iframe title={`Preview of ${target.item.name}`} src={url} />;
}

export function SharedContent() {
  const queryClient = useQueryClient();
  const sharedQuery = useQuery({
    queryKey: sharedQueryKeys.withMe,
    queryFn: ({ signal }) => getSharedWithMe(signal),
    staleTime: 30_000,
    gcTime: 0,
    refetchOnMount: "always",
    retry: (failureCount, error) => !(error instanceof SharedRequestError && [401, 403].includes(error.status)) && failureCount < 1,
  });
  const activeFilter = useSharedUiStore((state) => state.activeFilter);
  const searchQuery = useSharedUiStore((state) => state.searchQuery);
  const sortOrder = useSharedUiStore((state) => state.sortOrder);
  const viewMode = useSharedUiStore((state) => state.viewMode);
  const setActiveFilter = useSharedUiStore((state) => state.setActiveFilter);
  const setSearchQuery = useSharedUiStore((state) => state.setSearchQuery);
  const setSortOrder = useSharedUiStore((state) => state.setSortOrder);
  const setViewMode = useSharedUiStore((state) => state.setViewMode);
  const [folderPath, setFolderPath] = useState<FolderLevel[]>([]);
  const currentLevel = folderPath.at(-1);
  const directoryQuery = useQuery({
    queryKey: currentLevel ? sharedQueryKeys.directory(currentLevel.item.id, currentLevel.accessScope) : sharedQueryKeys.directory("", "inactive"),
    queryFn: ({ signal }) => {
      if (!currentLevel) throw new Error("No shared directory is selected.");
      const inheritedRoot = folderPath[0]?.item ?? currentLevel.item;
      return getSharedDirectoryContents(currentLevel.item.id, {
        role: inheritedRoot.role,
        owner: inheritedRoot.owner,
        shareToken: inheritedRoot.shareToken,
      }, currentLevel.ticket, signal);
    },
    enabled: Boolean(currentLevel),
    staleTime: 10_000,
    gcTime: 0,
    retry: false,
  });
  const [unlockTarget, setUnlockTarget] = useState<UnlockTarget | null>(null);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const unlockMutation = useMutation({
    mutationFn: ({ item, password, shareToken }: { item: SharedAsset; password: string; shareToken?: string | null }) => unlockSharedAsset(item, password, shareToken),
  });
  const isUnlocking = unlockMutation.isPending;
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [previewObject, setPreviewObject] = useState<PreviewObject | null>(null);
  const [previewFailure, setPreviewFailure] = useState<PreviewFailure | null>(null);
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const renameMutation = useMutation({
    mutationFn: ({ item, name, ticket }: { item: SharedAsset; name: string; ticket?: string }) => renameSharedAsset(item, name, ticket),
    onSettled: () => invalidateFileState(queryClient, [], "metadata"),
  });
  const isRenaming = renameMutation.isPending;
  const importMutation = useMutation({
    mutationFn: ({ item, ticket }: { item: SharedAsset; ticket?: string }) => importSharedAsset(item, ticket),
    onSettled: () => invalidateFileState(queryClient),
  });
  const importSharedItem = importMutation.mutateAsync;
  const [detailsTarget, setDetailsTarget] = useState<DetailTarget | null>(null);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const rootItems = sharedQuery.data ?? EMPTY_SHARED_ITEMS;
  const currentItems = currentLevel ? directoryQuery.data ?? EMPTY_SHARED_ITEMS : rootItems;
  const isLoading = !currentLevel && sharedQuery.isPending;
  const loadError = !currentLevel && !sharedQuery.data && sharedQuery.isError ? sharedQuery.error : null;
  const isFolderLoading = Boolean(currentLevel && directoryQuery.isLoading);
  const folderError = currentLevel && directoryQuery.isError ? directoryQuery.error : null;
  const folderNeedsUnlock = folderError instanceof SharedRequestError && folderError.requiresPassword;
  const previewKey = previewTarget?.requestId ?? "";
  const previewUrl = previewObject?.key === previewKey ? previewObject.url : null;
  const previewError = previewFailure?.key === previewKey ? previewFailure.message : null;

  useEffect(() => {
    if (!useSharedUiStore.persist.hasHydrated()) void useSharedUiStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!previewTarget) return;
    const controller = new AbortController();
    const key = previewTarget.requestId;
    let objectUrl: string | null = null;
    getSharedPreviewBlob(previewTarget.item, previewTarget.ticket, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewObject({ key, url: objectUrl });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPreviewFailure({ key, message: error instanceof Error ? error.message : "The file preview could not be loaded." });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewTarget]);

  const visibleItems = useMemo(() => currentItems
    .filter((item) => matchesFilter(item, activeFilter))
    .filter((item) => `${item.name} ${item.owner.name} ${item.owner.email} ${itemType(item)}`.toLocaleLowerCase().includes(searchQuery.trim().toLocaleLowerCase()))
    .toSorted((first, second) => {
      if (sortOrder === "name-asc" || sortOrder === "name-desc") {
        const difference = first.name.localeCompare(second.name, undefined, { sensitivity: "base", numeric: true });
        return sortOrder === "name-asc" ? difference : -difference;
      }
      const difference = Date.parse(second.updatedAt || second.sharedAt) - Date.parse(first.updatedAt || first.sharedAt);
      return sortOrder === "recent" ? difference : -difference;
    }), [activeFilter, currentItems, searchQuery, sortOrder]);

  const stats = useMemo(() => [
    { label: "Shared with you", value: rootItems.length, detail: "Available files and folders", icon: UsersRound, tone: "blue" },
    { label: "Files", value: rootItems.filter((item) => item.kind === "file").length, detail: "Shared documents and media", icon: File, tone: "green" },
    { label: "Folders", value: rootItems.filter((item) => item.kind === "folder").length, detail: "Shared folder access", icon: Folder, tone: "purple" },
    { label: "Can edit", value: rootItems.filter((item) => item.role === "collaborator").length, detail: "Items with editor access", icon: ShieldCheck, tone: "orange" },
  ], [rootItems]);

  const closeUnlock = useCallback(() => {
    if (isUnlocking) return;
    setUnlockTarget(null);
    setUnlockPassword("");
    setUnlockError(null);
  }, [isUnlocking]);

  const openFolder = useCallback((item: SharedAsset, ticket?: string) => {
    const inheritedTicket = ticket ?? folderPath.at(-1)?.ticket;
    setFolderPath((path) => [...path, { item, ticket: inheritedTicket, accessScope: crypto.randomUUID() }]);
    setSearchQuery("");
  }, [folderPath, setSearchQuery]);

  const beginRename = useCallback((item: SharedAsset) => {
    const ticket = currentLevel?.ticket;
    // The directory rename endpoint does not accept password tickets yet. Keep that
    // action unavailable for protected folders instead of showing a guaranteed failure.
    if (item.kind === "folder" && (ticket || item.isPasswordProtected)) return;
    if (item.isPasswordProtected && !item.isUnlocked && !ticket) {
      setUnlockTarget({ item, action: "rename", shareToken: item.shareToken });
      setUnlockPassword("");
      setUnlockError(null);
      return;
    }
    setRenameTarget({ item, name: item.name, ticket });
  }, [currentLevel?.ticket]);

  const canRenameItem = (item: SharedAsset) => item.role === "collaborator"
    && !(item.kind === "folder" && (Boolean(currentLevel?.ticket) || item.isPasswordProtected));

  const runAction = useCallback(async (action: SharedAction, item: SharedAsset, ticket?: string) => {
    if (item.isPasswordProtected && !item.isUnlocked && !ticket) {
      setUnlockTarget({ item, action });
      setUnlockPassword("");
      setUnlockError(null);
      return;
    }

    if (action === "open") {
      await openFolder(item, ticket);
      return;
    }

    try {
      if (action === "preview") {
        setPreviewFailure(null);
        setPreviewTarget({ item, ticket, requestId: crypto.randomUUID() });
        return;
      }
      if (action === "download") {
        if (item.kind === "folder") await downloadSharedFolder(item, ticket);
        else await downloadSharedFile(item, ticket);
        showSuccess({ title: "Download started", message: `“${item.name}” is being downloaded.` });
        return;
      }
      const result = await importSharedItem({ item, ticket });
      showSuccess({ title: "Imported to My Drive", message: result.message ?? `“${item.name}” was added to your root folder.` });
    } catch (error) {
      if (error instanceof SharedRequestError && error.requiresPassword) {
        setUnlockTarget({ item, action, shareToken: error.shareToken ?? item.shareToken });
        setUnlockError(null);
        return;
      }
      showError({ title: action === "import" ? "Import failed" : "Operation failed", message: error instanceof Error ? error.message : `Could not complete this action for “${item.name}”.` });
    }
  }, [importSharedItem, openFolder, showError, showSuccess]);

  const runCurrentAction = useCallback((action: SharedAction, item: SharedAsset) => {
    return runAction(action, item, currentLevel?.ticket);
  }, [currentLevel?.ticket, runAction]);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!unlockTarget || unlockPassword.trim().length < 8) return;
    setUnlockError(null);
    try {
      const result = await unlockMutation.mutateAsync({ item: unlockTarget.item, password: unlockPassword, shareToken: unlockTarget.shareToken });
      if (!result.verified || !result.authTicket) throw new Error("The security key could not unlock this item.");
      const { item, action } = unlockTarget;
      setUnlockTarget(null);
      setUnlockPassword("");
      setUnlockError(null);
      if (action === "rename") {
        setRenameTarget({ item: { ...item, isUnlocked: true }, name: item.name, ticket: result.authTicket });
        showSuccess({ title: "Access unlocked", message: `You can now rename “${item.name}”.` });
      } else {
        await runAction(action, { ...item, isUnlocked: true }, result.authTicket);
      }
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : "Could not verify the security key.");
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!renameTarget || !renameTarget.name.trim()) return;
    const { item, name } = renameTarget;
    try {
      const nextName = name.trim();
      await renameMutation.mutateAsync({ item, name: nextName, ticket: renameTarget.ticket });
      const updateItem = (candidate: SharedAsset) => candidate.id === item.id ? { ...candidate, name: nextName } : candidate;
      queryClient.setQueryData<SharedAsset[]>(sharedQueryKeys.withMe, (current) => current?.map(updateItem));
      queryClient.setQueriesData<SharedAsset[]>({ queryKey: sharedQueryKeys.directories }, (current) => current?.map(updateItem));
      setFolderPath((path) => path.map((level) => ({ ...level, item: updateItem(level.item) })));
      setRenameTarget(null);
      showSuccess({ title: "Name updated", message: `“${nextName}” was renamed successfully.` });
    } catch (error) {
      showError({ title: "Rename failed", message: error instanceof Error ? error.message : "The shared item could not be renamed." });
    }
  }

  function navigateToLevel(index: number) {
    setFolderPath((path) => path.slice(0, index));
    setSearchQuery("");
  }

  const currentTitle = currentLevel?.item.name ?? "Shared with you";

  return (
    <section className={styles.section} aria-labelledby="shared-content-title">
      <div className={styles.statsGrid} aria-label="Sharing summary">
        {stats.map((stat) => <StatCard key={stat.label} {...stat} />)}
      </div>

      <div className={styles.contentHeader}>
        <div>
          <h2 id="shared-content-title">{currentTitle} <span>{visibleItems.length}</span></h2>
          <p>{currentLevel ? `Shared by ${currentLevel.item.owner.name || "another user"}` : "Files and folders other people have shared with you."}</p>
        </div>
      </div>

      <nav className={styles.breadcrumbs} aria-label="Shared folder path">
        <button type="button" aria-current={!folderPath.length ? "page" : undefined} onClick={() => navigateToLevel(0)}><UsersRound />Shared with you</button>
        {folderPath.map((level, index) => <span key={`${level.item.id}-${index}`}><ChevronRight aria-hidden="true" /><button type="button" aria-current={index === folderPath.length - 1 ? "page" : undefined} onClick={() => navigateToLevel(index + 1)}>{level.item.name}</button></span>)}
      </nav>

      <div className={styles.toolbar} data-radius-surface="panel" aria-label="Shared item controls">
        <label className={styles.searchField}>
          <Search aria-hidden="true" />
          <span className={styles.visuallyHidden}>Search shared items</span>
          <input onChange={(event) => setSearchQuery(event.target.value)} placeholder="Search shared items..." type="search" value={searchQuery} />
          {searchQuery ? <button type="button" className={styles.clearSearch} aria-label="Clear search" onClick={() => setSearchQuery("")}><X /></button> : null}
        </label>
        <div className={styles.filterGroup} aria-label="Shared item filters" role="group">
          {filters.map(({ id, label, icon: Icon }) => <button className={`${styles.filterButton} ${activeFilter === id ? styles.filterActive : ""}`} key={id} onClick={() => setActiveFilter(id)} type="button" aria-pressed={activeFilter === id}><Icon aria-hidden="true" /><span>{label}</span></button>)}
        </div>
        <SortMenu value={sortOrder} onChange={setSortOrder} />
        <div className={styles.viewButtons} aria-label="View mode">
          <button className={viewMode === "list" ? styles.viewButtonActive : styles.viewButton} aria-label="List view" aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")} type="button"><List /></button>
          <button className={viewMode === "grid" ? styles.viewButtonActive : styles.viewButton} aria-label="Grid view" aria-pressed={viewMode === "grid"} onClick={() => setViewMode("grid")} type="button"><Grid2X2 /></button>
        </div>
      </div>

      <div className={styles.sharedSurface} data-radius-surface="card" data-glass-hover="none">
        {isLoading ? <div className={styles.statePanel} role="status"><LoaderCircle className={styles.spinner} /><strong>Loading shared items</strong><span>Checking your sharing permissions…</span></div> : null}
        {!isLoading && loadError ? <div className={styles.statePanel} role="alert"><span className={styles.stateIcon}><X /></span><strong>Could not load shared items</strong><span>{loadError instanceof Error ? loadError.message : "Could not load shared items."}</span><button type="button" onClick={() => { void sharedQuery.refetch(); }}>Try again</button></div> : null}
        {!isLoading && !loadError && isFolderLoading ? <div className={styles.statePanel} role="status"><LoaderCircle className={styles.spinner} /><strong>Opening {currentTitle}</strong><span>Loading folder contents…</span></div> : null}
        {!isLoading && !loadError && !isFolderLoading && folderError ? <div className={`${styles.statePanel} ${styles.errorState}`} role="alert"><strong>{folderNeedsUnlock ? "Security key required" : "Folder could not be opened"}</strong><span>{folderNeedsUnlock ? "This folder is protected. Unlock it to view its contents." : folderError instanceof Error ? folderError.message : "Could not open this shared folder."}</span><button type="button" onClick={() => {
          if (folderNeedsUnlock && currentLevel) {
            const item = currentLevel.item;
            setFolderPath((path) => path.at(-1)?.accessScope === currentLevel.accessScope ? path.slice(0, -1) : path);
            setUnlockTarget({ item, action: "open", shareToken: folderError instanceof SharedRequestError ? folderError.shareToken ?? item.shareToken : item.shareToken });
            setUnlockError(null);
            return;
          }
          void directoryQuery.refetch();
        }}>{folderNeedsUnlock ? "Unlock folder" : "Try again"}</button></div> : null}
        {!isLoading && !loadError && !isFolderLoading && !folderError && visibleItems.length === 0 ? (
          <div className={styles.statePanel}>
            <span className={styles.stateIcon}>{searchQuery ? <Search /> : <UsersRound />}</span>
            <strong>{searchQuery || activeFilter !== "all" ? "No matching shared items" : currentLevel ? "This shared folder is empty" : "Nothing has been shared with you yet"}</strong>
            <span>{searchQuery || activeFilter !== "all" ? "Try changing your search or filters." : currentLevel ? "The owner has not added files or folders here." : "When someone shares a file or folder with you, it will appear here."}</span>
            {searchQuery || activeFilter !== "all" ? <button type="button" onClick={() => { setSearchQuery(""); setActiveFilter("all"); }}>Clear filters</button> : null}
          </div>
        ) : null}
        {!isLoading && !loadError && !isFolderLoading && !folderError && visibleItems.length > 0 ? viewMode === "list" ? (
          <>
            <div className={styles.tableHeader} aria-hidden="true"><span>Name</span><span>Type</span><span>Shared by</span><span>Access</span><span>Shared</span><span>Size</span><span>Actions</span></div>
            {visibleItems.map((item) => <SharedRow key={`${item.kind}-${item.id}`} item={item} onAction={runCurrentAction} onRename={beginRename} onDetails={setDetailsTarget} canRename={canRenameItem(item)} />)}
          </>
        ) : (
          <div className={styles.sharedCardGrid}>
            {visibleItems.map((item) => <SharedCard key={`${item.kind}-${item.id}`} item={item} onAction={runCurrentAction} onRename={beginRename} onDetails={setDetailsTarget} canRename={canRenameItem(item)} />)}
          </div>
        ) : null}
      </div>

      {unlockTarget ? <DialogShell title="Security key required" subtitle={unlockTarget.item.name} onClose={closeUnlock} footer={<><button type="button" className={styles.secondaryButton} onClick={closeUnlock} disabled={isUnlocking}>Cancel</button><button type="submit" form="shared-unlock-form" className={styles.primaryButton} disabled={isUnlocking || unlockPassword.trim().length < 8}>{isUnlocking ? <LoaderCircle className={styles.spinner} /> : <KeyRound />}Unlock item</button></>}>
        <div className={styles.dialogMessage}><span className={styles.dialogIcon}><LockKeyhole /></span><p>This shared item is protected by its owner. Enter the security key to continue.</p></div>
        <form id="shared-unlock-form" className={styles.dialogForm} onSubmit={handleUnlock}><label htmlFor="shared-unlock-password">Security key</label><input autoFocus id="shared-unlock-password" type="password" value={unlockPassword} onChange={(event) => { setUnlockPassword(event.target.value); setUnlockError(null); }} autoComplete="current-password" placeholder="At least 8 characters" minLength={8} maxLength={128} required disabled={isUnlocking} />{unlockError ? <p className={styles.dialogError} role="alert">{unlockError}</p> : null}</form>
      </DialogShell> : null}

      {previewTarget ? <DialogShell title={previewTarget.item.name} subtitle={`${itemType(previewTarget.item)} · Shared by ${previewTarget.item.owner.name || "Owner"}`} onClose={() => setPreviewTarget(null)} panelClassName={styles.previewDialogCard} footer={<><span className={styles.previewHint}><ShieldCheck />Access is checked by MeghVault</span><button type="button" className={styles.secondaryButton} onClick={() => runAction("download", previewTarget.item, previewTarget.ticket)}><Download />Download</button></>}>
        <div className={styles.previewFrame}>
          <SharedPreviewContent target={previewTarget} url={previewUrl} error={previewError} />
        </div>
      </DialogShell> : null}

      {renameTarget ? <DialogShell title="Rename shared item" subtitle="The new name is visible to everyone with access." onClose={() => { if (!isRenaming) setRenameTarget(null); }} footer={<><button type="button" className={styles.secondaryButton} onClick={() => setRenameTarget(null)} disabled={isRenaming}>Cancel</button><button type="submit" form="shared-rename-form" className={styles.primaryButton} disabled={isRenaming || !renameTarget.name.trim()}>{isRenaming ? <LoaderCircle className={styles.spinner} /> : <Check />}Save name</button></>}>
        <form id="shared-rename-form" className={styles.dialogForm} onSubmit={handleRename}><label htmlFor="shared-new-name">Name</label><RenameInput id="shared-new-name" originalName={renameTarget.item.name} kind={renameTarget.item.kind} maxLength={180} value={renameTarget.name} onChange={(name) => setRenameTarget({ ...renameTarget, name })} disabled={isRenaming} /></form>
      </DialogShell> : null}

      {detailsTarget ? <DialogShell title="Item details" subtitle={detailsTarget.name} onClose={() => setDetailsTarget(null)} footer={<button type="button" className={styles.secondaryButton} onClick={() => setDetailsTarget(null)}>Close</button>}>
        <div className={styles.detailOwner}><span>Shared by</span><SharedOwner item={detailsTarget} /></div>
        <dl className={styles.detailGrid}><div><dt>Type</dt><dd>{itemType(detailsTarget)}</dd></div><div><dt>Access</dt><dd>{detailsTarget.role === "collaborator" ? "Editor" : "Viewer"}</dd></div><div><dt>Shared</dt><dd>{formatDate(detailsTarget.sharedAt)}</dd></div><div><dt>Last modified</dt><dd>{formatDate(detailsTarget.updatedAt)}</dd></div>{detailsTarget.kind === "file" ? <div><dt>Size</dt><dd>{formatFileSize(detailsTarget.sizeBytes)}</dd></div> : null}{detailsTarget.isPasswordProtected ? <div><dt>Security</dt><dd><LockKeyhole />Password protected</dd></div> : null}</dl>
      </DialogShell> : null}
    </section>
  );
}

function SortMenu({ value, onChange }: { value: SortOrder; onChange: (value: SortOrder) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedOption = sortOptions.find((option) => option.id === value) ?? sortOptions[0];
  useEffect(() => {
    if (!isOpen) return;
    function outside(event: PointerEvent) { if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false); }
    function escape(event: KeyboardEvent) { if (event.key === "Escape") setIsOpen(false); }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [isOpen]);

  return <div className={styles.selectMenu} ref={menuRef}><button aria-expanded={isOpen} aria-haspopup="listbox" className={styles.selectButton} onClick={() => setIsOpen((open) => !open)} type="button"><span className={styles.visuallyHidden}>Sort shared items</span>{selectedOption.label}<ChevronDown className={isOpen ? styles.sortMenuChevronOpen : ""} aria-hidden="true" /></button>{isOpen ? <div className={styles.sortMenu} aria-label="Sort shared items" role="listbox">{sortOptions.map((option) => <button aria-selected={option.id === value} className={`${styles.sortOption} ${option.id === value ? styles.sortOptionActive : ""}`} key={option.id} onClick={() => { onChange(option.id); setIsOpen(false); }} role="option" type="button">{option.label}</button>)}</div> : null}</div>;
}
