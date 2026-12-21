
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { createPortal } from "react-dom";
import {
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, Copy, Download, ExternalLink,
  Eye, FileText, Files, Folder, FolderInput, FolderOpen, FolderPlus, Globe2,
  HardDrive, Info, Link2, LoaderCircle, LockKeyhole, Search, Share2, ShieldCheck,
  Palette, Star, UserPlus, Users, X,
} from "lucide-react";
import { useFileAccessUrl } from "@/lib/hooks/use-file-access-url";
import { invalidateFileState } from "@/lib/files/invalidate-file-state";
import { RenameInput } from "./RenameInput";
import {
  createFolder, getDetails, getMoveFolders, getShareSettings,
  inviteCollaboratorsById, removeCollaborator, searchShareableUsers,
  updateCollaboratorRole, updateShareLinkSettings,
  type Resource, type ShareLinkPatch, type ShareSettings,
} from "@/lib/api/files";
import { fileQueryKeys } from "@/lib/query-keys";
import type { DirectoryItem } from "./files.types";
import type { ItemAction } from "./CardActions";
import { folderColorOptions, type FolderColor } from "@/lib/folders/folder-color";
import { SourceBadge } from "./SourceBadge";
import { ColorfulFolderIcon } from "./ColorfulFolderIcon";
import { formatByteCount, formatFileSize, formatModifiedAt } from "./file-format";
import { useFilesUi } from "@/stores/files-ui.store";
import { useToastStore } from "@/stores/toast.store";
import styles from "./MyFiles.module.css";
import { documentPreviewKind } from "@/lib/files/preview-policy";
import { DocumentPreview } from "./previews/DocumentPreview";
import { PreviewExpandButton } from "./previews/PreviewExpandButton";
import { PreviewSkeleton } from "./previews/PreviewSkeleton";
import { MediaPreview } from "./previews/MediaPreview";

type DialogProps = {
  parentId: string | null;
  selected: readonly DirectoryItem[];
  starredIds: ReadonlySet<string>;
  busy: boolean;
  error: string | null;
  onCreate: (name: string) => void;
  onRename: (item: DirectoryItem, name: string) => void;
  onMove: (items: readonly DirectoryItem[], targetId: string | null) => void;
  onTrash: (items: readonly DirectoryItem[]) => void;
  onUpdateFolderColor: (folder: Extract<DirectoryItem, { kind: "folder" }>, color: FolderColor) => void;
  onNavigate: (id: string | null) => void;
  onItemAction: (action: ItemAction, item: DirectoryItem) => void;
  onSelectedItemOperationComplete?: (item: DirectoryItem) => void;
};

type ShareTab = "people" | "link";
type ExpirationOption = NonNullable<ShareLinkPatch["expirationOption"]>;
const emailSearchSchema = z.string().trim().email().max(254);
const expirationOptions: { value: ExpirationOption; label: string; hours: number }[] = [
  { value: "never", label: "Never", hours: Number.POSITIVE_INFINITY },
  { value: "1hour", label: "1 hour", hours: 1 },
  { value: "1day", label: "1 day", hours: 24 },
  { value: "7days", label: "7 days", hours: 168 },
  { value: "30days", label: "30 days", hours: 720 },
];

type ThemeDropdownOption<T extends string> = { value: T; label: string };

function ThemeDropdown<T extends string>({
  value, options, onChange, label, disabled = false, className,
}: {
  value: T;
  options: ThemeDropdownOption<T>[];
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [opensAbove, setOpensAbove] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const boundary = rootRef.current?.closest("[data-share-dialog-body]");
    if (trigger && boundary) {
      const triggerRect = trigger.getBoundingClientRect();
      const boundaryRect = boundary.getBoundingClientRect();
      const menuHeight = (rootRef.current?.querySelector("[role=menu]")?.getBoundingClientRect().height ?? options.length * 38 + 16);
      const spaceBelow = boundaryRect.bottom - triggerRect.bottom;
      const spaceAbove = triggerRect.top - boundaryRect.top;
      setOpensAbove(spaceBelow < menuHeight && spaceAbove > spaceBelow);
    }
    optionRefs.current[selectedIndex]?.focus();
  }, [open, selectedIndex, options.length]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const focusOption = (index: number) => optionRefs.current[Math.max(0, Math.min(index, options.length - 1))]?.focus();

  return <div ref={rootRef} className={classes(styles.themeDropdown, className)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
    <button
      ref={triggerRef}
      type="button"
      className={styles.themeDropdownTrigger}
      aria-label={label}
      aria-haspopup="menu"
      aria-expanded={open}
      disabled={disabled}
      onClick={() => setOpen((current) => !current)}
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
        }
      }}
    >
      <span>{options.find((option) => option.value === value)?.label ?? "Select"}</span>
      <ChevronDown aria-hidden="true" />
    </button>
    {open ? <div className={styles.themeDropdownMenu} data-placement={opensAbove ? "above" : "below"} role="menu" aria-label={label}>
      {options.map((option, index) => <button
        ref={(node) => { optionRefs.current[index] = node; }}
        key={option.value}
        type="button"
        role="menuitemradio"
        aria-checked={option.value === value}
        disabled={disabled}
        className={styles.themeDropdownOption}
        onClick={() => { onChange(option.value); close(); }}
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.preventDefault(); close(); }
          else if (event.key === "ArrowDown") { event.preventDefault(); focusOption((index + 1) % options.length); }
          else if (event.key === "ArrowUp") { event.preventDefault(); focusOption((index - 1 + options.length) % options.length); }
          else if (event.key === "Home") { event.preventDefault(); focusOption(0); }
          else if (event.key === "End") { event.preventDefault(); focusOption(options.length - 1); }
        }}
      >
        <span>{option.label}</span>
        {option.value === value ? <span className={styles.themeDropdownCurrent}>Current</span> : null}
      </button>)}
    </div> : null}
  </div>;
}

function ShareSwitch({ checked, disabled, label, onChange }: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return <button
    type="button"
    role="switch"
    aria-label={label}
    aria-checked={checked}
    disabled={disabled}
    className={classes(styles.shareSwitch, checked && styles.shareSwitchOn)}
    onClick={() => onChange(!checked)}
  >
    <span className={styles.shareSwitchState}>{checked ? "On" : "Off"}</span>
    <span className={styles.shareSwitchTrack} aria-hidden="true"><span /></span>
  </button>;
}

function readableError(error: unknown) { return error instanceof Error ? error.message : "Unable to load this information."; }
function isPreviewable(name: string) { return Boolean(documentPreviewKind(name)) || /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|mp3|wav)$/i.test(name); }
function isImage(name: string) { return /\.(png|jpe?g|gif|webp|svg)$/i.test(name); }
function isVideo(name: string) { return /\.(mp4|webm|mov)$/i.test(name); }
function isAudio(name: string) { return /\.(mp3|wav)$/i.test(name); }
function classes(...values: (string | false | undefined)[]) { return values.filter(Boolean).join(" "); }
function activityLabel(action: string) {
  const labels: Record<string, string> = {
    upload: "Uploaded", rename: "Renamed", color: "Changed folder color", trash: "Moved to Trash", restore: "Restored",
    share: "Shared", star: "Added to Starred", import: "Imported", move: "Moved", download: "Downloaded",
  };
  return labels[action] ?? "Opened";
}
function expirationForDate(value: string | null | undefined): ExpirationOption {
  if (!value) return "never";
  const remainingHours = (Date.parse(value) - Date.now()) / 3_600_000;
  if (!Number.isFinite(remainingHours) || remainingHours <= 0) return "never";
  return expirationOptions.slice(1).reduce((closest, candidate) =>
    Math.abs(candidate.hours - remainingHours) < Math.abs(closest.hours - remainingHours) ? candidate : closest,
  ).value;
}
function updateShareCache(queryClient: ReturnType<typeof useQueryClient>, itemId: string, update: (value: ShareSettings) => ShareSettings) {
  queryClient.setQueryData<ShareSettings>(fileQueryKeys.share.item(itemId), (current) => current ? update(current) : current);
}

function FolderColorEditor({ folder, busy, onCancel, onSave }: {
  folder: Extract<DirectoryItem, { kind: "folder" }>;
  busy: boolean;
  onCancel: () => void;
  onSave: (color: FolderColor) => void;
}) {
  const [selectedColor, setSelectedColor] = useState(folder.color);
  const selectedLabel = folderColorOptions.find((option) => option.value === selectedColor)?.label ?? "Blue";

  return <div className={`${styles.dialogBody} ${styles.folderColorBody}`}>
    <div className={styles.folderColorPreview}>
      <ColorfulFolderIcon color={selectedColor} size={52} />
      <div><strong>{folder.name}</strong><span>{selectedLabel} folder color</span></div>
    </div>
    <p>Choose a color for this folder. It will stay the same across your drive.</p>
    <div className={styles.folderColorGrid} role="group" aria-label="Folder colors">
      {folderColorOptions.map((option) => <button
        key={option.value}
        type="button"
        className={`${styles.folderColorOption} ${selectedColor === option.value ? styles.folderColorOptionSelected : ""}`}
        aria-pressed={selectedColor === option.value}
        aria-label={`Set folder color to ${option.label}`}
        title={option.label}
        onClick={() => setSelectedColor(option.value)}
      >
        <span className={styles.folderColorDot} style={{ backgroundColor: option.front }} aria-hidden="true" />
        <span>{option.label}</span>
        {selectedColor === option.value ? <Check aria-hidden="true" /> : null}
      </button>)}
    </div>
    <div className={styles.dialogFooter}>
      <button type="button" onClick={onCancel}>Cancel</button>
      <button type="button" className={styles.primaryAction} disabled={busy || selectedColor === folder.color} onClick={() => onSave(selectedColor)}>
        {busy ? <><LoaderCircle className={styles.spinner} aria-hidden="true" />Saving…</> : <><Palette aria-hidden="true" />Save color</>}
      </button>
    </div>
  </div>;
}

export function FilesDialogs({
  selected, starredIds, busy, error, onCreate, onRename, onMove,
  onTrash, onUpdateFolderColor, onNavigate, onItemAction, onSelectedItemOperationComplete,
}: DialogProps) {
  const queryClient = useQueryClient();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const dialog = useFilesUi((state) => state.dialog);
  const activeItem = useFilesUi((state) => state.activeItem);
  const access = useFileAccessUrl(activeItem?.kind === "file" ? activeItem.id : undefined, dialog === "preview" || dialog === "details");
  const closeDialog = useFilesUi((state) => state.closeDialog);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previewPanelRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const busyRef = useRef(busy);
  const [name, setName] = useState(dialog === "rename" ? activeItem?.name ?? "" : "");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [moveSearch, setMoveSearch] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [shareTab, setShareTab] = useState<ShareTab>("people");
  const [userSearch, setUserSearch] = useState("");
  const [debouncedUserSearch, setDebouncedUserSearch] = useState("");
  const normalizedUserSearch = userSearch.trim().slice(0, 254);
  const canSearchUsers = emailSearchSchema.safeParse(normalizedUserSearch).success;
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [selectedRole, setSelectedRole] = useState<"viewer" | "collaborator">("viewer");
  const [linkExpirationOverride, setLinkExpirationOverride] = useState<ExpirationOption | null>(null);
  const [editingPassword, setEditingPassword] = useState(false);
  const [linkPassword, setLinkPassword] = useState("");
  const [copiedValue, setCopiedValue] = useState<"path" | "name" | "link" | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const moveItems = activeItem ? [activeItem] : selected;
  const excluded = moveItems.filter((item) => item.kind === "folder").map((item) => item.id);
  const activeItemId = activeItem?.id;
  const details = useQuery({
    queryKey: fileQueryKeys.details.item(activeItemId),
    queryFn: ({ signal }) => getDetails(activeItem as DirectoryItem, signal),
    enabled: dialog === "details" && Boolean(activeItem),
  });
  const share = useQuery({
    queryKey: fileQueryKeys.share.item(activeItemId),
    queryFn: ({ signal }) => getShareSettings(activeItem as DirectoryItem, signal),
    enabled: dialog === "share" && Boolean(activeItem),
  });
  const shareUsers = useQuery({
    queryKey: fileQueryKeys.shareUsers.search(activeItemId, debouncedUserSearch),
    queryFn: ({ signal }) => searchShareableUsers(activeItem as DirectoryItem, debouncedUserSearch, signal),
    enabled: dialog === "share" && share.data?.isOwner === true && shareTab === "people"
      && canSearchUsers && normalizedUserSearch === debouncedUserSearch,
    staleTime: 20_000,
  });
  const folders = useQuery({
    queryKey: fileQueryKeys.moveFolders.excluding(excluded),
    queryFn: ({ signal }) => getMoveFolders(excluded, signal),
    enabled: dialog === "move",
  });
  const shareToken = share.data?.linkSettings.shareToken;
  const shareUrl = shareToken
    ? `${typeof window === "undefined" ? "" : window.location.origin}/share/${shareToken}`
    : "";
  const linkExpiration = linkExpirationOverride ?? expirationForDate(share.data?.linkSettings.expiresAt);

  useEffect(() => {
    if (!dialog) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nameInput = (dialog === "rename" || dialog === "create") ? document.getElementById("files-item-name") as HTMLInputElement | null : null;
    if (nameInput) { nameInput.focus(); if (dialog === "rename") nameInput.select(); }
    else closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.fullscreenElement && !busyRef.current) closeDialog();
      if (event.key === "Tab") {
        const panel = closeButtonRef.current?.closest<HTMLElement>("[role='dialog']");
        const focusable = panel ? [...panel.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), [tabindex='0']")] : [];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (document.activeElement instanceof HTMLElement) previousFocus.current?.focus();
    };
  }, [dialog, closeDialog]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedUserSearch(normalizedUserSearch), normalizedUserSearch ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [normalizedUserSearch]);

  const inviteMutation = useMutation({
    onSettled: () => invalidateFileState(queryClient, [], "metadata"),
    mutationFn: ({ userIds, role }: { userIds: string[]; role: "viewer" | "collaborator" }) => inviteCollaboratorsById(activeItem as DirectoryItem, userIds, role),
    onSuccess: (result) => {
      if (activeItemId) updateShareCache(queryClient, activeItemId, (current) => ({ ...current, collaborators: result.collaborators }));
      showSuccess({ title: "Access shared", message: "The selected people can now access “" + (activeItem?.name ?? "this item") + "”." });
      setSelectedUserIds(new Set());
      if (activeItem) onSelectedItemOperationComplete?.(activeItem);
    },
    onError: (cause) => showError({ title: "Share failed", message: readableError(cause) }),
  });
  const removeMutation = useMutation({
    onSettled: () => invalidateFileState(queryClient, [], "metadata"),
    mutationFn: (userId: string) => removeCollaborator(activeItem as DirectoryItem, userId),
    onSuccess: (result, userId) => {
      if (activeItemId) updateShareCache(queryClient, activeItemId, (current) => ({ ...current, collaborators: result.collaborators }));
      showSuccess({ title: "Access removed", message: "The collaborator can no longer access this item." });
      setSelectedUserIds((current) => { const next = new Set(current); next.delete(userId); return next; });
      if (activeItem) onSelectedItemOperationComplete?.(activeItem);
    },
    onError: (cause) => showError({ title: "Could not remove access", message: readableError(cause) }),
  });
  const roleMutation = useMutation({
    onSettled: () => invalidateFileState(queryClient, [], "metadata"),
    mutationFn: ({ userId, role }: { userId: string; role: "viewer" | "collaborator" }) => updateCollaboratorRole(activeItem as DirectoryItem, userId, role),
    onSuccess: (result) => {
      if (activeItemId) updateShareCache(queryClient, activeItemId, (current) => ({ ...current, collaborators: current.collaborators.map((person) => person.userId === result.collaborator.userId ? { ...person, role: result.collaborator.role } : person) }));
      showSuccess({ title: "Permission updated", message: "The collaborator’s role has been changed." });
      if (activeItem) onSelectedItemOperationComplete?.(activeItem);
    },
    onError: (cause) => { showError({ title: "Could not update permission", message: readableError(cause) }); },
  });
  const linkMutation = useMutation({
    onSettled: () => invalidateFileState(queryClient, [], "metadata"),
    mutationFn: (patch: ShareLinkPatch) => updateShareLinkSettings(activeItem as DirectoryItem, patch),
    onSuccess: (linkSettings) => {
      if (activeItemId) updateShareCache(queryClient, activeItemId, (current) => ({ ...current, linkSettings }));
      showSuccess({ title: "Link settings saved", message: "The share link preferences were updated." });
      setEditingPassword(false);
      setLinkPassword("");
      if (activeItem) onSelectedItemOperationComplete?.(activeItem);
    },
    onError: (cause) => { setLinkExpirationOverride(null); showError({ title: "Could not save link settings", message: readableError(cause) }); },
  });
  const createDestinationMutation = useMutation({
    onSettled: () => invalidateFileState(queryClient),
    mutationFn: ({ folderName, destinationId }: { folderName: string; destinationId: string | null }) => createFolder(folderName, destinationId),
    onSuccess: () => {
      setNewFolderName("");
      setShowCreateFolder(false);
      showSuccess({ title: "Folder created", message: "The destination folder is ready." });

    },
    onError: (cause) => showError({ title: "Could not create folder", message: readableError(cause) }),
  });

  const folderMap = useMemo(() => new Map((folders.data ?? []).map((folder) => [folder.id, folder])), [folders.data]);
  const currentPath = useMemo(() => {
    const chain: { id: string; name: string }[] = [];
    const visited = new Set<string>();
    let cursor = currentFolderId;
    while (cursor && folderMap.has(cursor) && !visited.has(cursor)) {
      visited.add(cursor);
      const folder = folderMap.get(cursor)!;
      chain.unshift({ id: folder.id, name: folder.name });
      cursor = folder.parentDirId;
    }
    return [{ id: null, name: "My Drive" }, ...chain];
  }, [currentFolderId, folderMap]);
  const visibleFolders = useMemo(() => (folders.data ?? []).filter((folder) =>
    folder.parentDirId === currentFolderId && folder.name.toLocaleLowerCase().includes(moveSearch.trim().toLocaleLowerCase()),
  ), [folders.data, currentFolderId, moveSearch]);
  const destinationName = targetId ? folderMap.get(targetId)?.name ?? "Selected folder" : "My Drive";
  const alreadyInDestination = moveItems.length > 0 && moveItems.every((item) => item.parentId === targetId);
  const shareBusy = inviteMutation.isPending || removeMutation.isPending || roleMutation.isPending || linkMutation.isPending;
  useEffect(() => { busyRef.current = busy || shareBusy; }, [busy, shareBusy]);

  if (!dialog || typeof document === "undefined") return null;
  const title = {
    create: "New folder", rename: "Rename item", "folder-color": "Folder color", move: moveItems.length > 1 ? "Move " + moveItems.length + " items" : "Move item",
    share: "Share", details: activeItem?.kind === "folder" ? "Folder details" : "File details",
    preview: activeItem?.name ?? "Preview", trash: "Move to Trash",
  }[dialog];
  const resource = activeItem as Resource | null;
  const directUrl = resource?.kind === "file" ? access.data || "" : "";
  const itemsToTrash = activeItem ? [activeItem] : selected;
  const detail = details.data;
  const fullPath = detail?.fullPath ?? "My Drive / " + (activeItem?.name ?? "");
  const fallbackImageUrl = activeItem?.kind === "file" && isImage(activeItem.name) ? directUrl : "";
  const shareError = share.isError ? readableError(share.error) : null;
  const panelClass = classes(styles.dialogPanel, dialog === "details" && styles.detailsDialogPanel, dialog === "share" && styles.shareDialogPanel, dialog === "move" && styles.moveDialogPanel, dialog === "preview" && styles.previewDialogPanel, dialog === "preview" && activeItem?.kind === "file" && isImage(activeItem.name) && styles.previewImageDialogPanel);

  async function copyText(value: string, kind: "path" | "name" | "link", label: string) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
      await navigator.clipboard.writeText(value);
      setCopiedValue(kind);
      showSuccess({ title: label + " copied", message: label + " is ready to paste." });
      window.setTimeout(() => setCopiedValue((current) => current === kind ? null : current), 1800);
    } catch (cause) {
      showError({ title: "Could not copy " + label.toLowerCase(), message: readableError(cause) });
    }
  }

  return createPortal(<div className={styles.dialogBackdrop} onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && !shareBusy) closeDialog(); }}>
    <section ref={previewPanelRef} className={panelClass} role="dialog" aria-modal="true" aria-labelledby="files-dialog-title" aria-describedby={dialog === "details" && activeItem ? "files-dialog-subtitle" : undefined}>
      <header className={styles.dialogHeader}>
        <div className={styles.dialogHeading}>
          <span className={styles.dialogHeadingIcon} aria-hidden="true">{dialog === "move" ? <FolderInput /> : dialog === "share" ? <Share2 /> : dialog === "details" ? <Info /> : dialog === "preview" ? <Eye /> : dialog === "folder-color" ? <Palette /> : <Folder />}</span>
          <div><h2 id="files-dialog-title" title={title}>{title}</h2>{activeItem && dialog !== "create" && dialog !== "rename" && dialog !== "preview" ? <p id="files-dialog-subtitle" title={activeItem.name}>{activeItem.name}</p> : null}</div>
        </div>
        <div className={styles.previewHeaderActions}>
          {dialog === "preview" ? <PreviewExpandButton panel={previewPanelRef} className={styles.dialogClose}/> : null}
          <button ref={closeButtonRef} className={styles.dialogClose} type="button" onClick={closeDialog} disabled={busy || shareBusy} aria-label="Close dialog"><X aria-hidden="true" /></button>
        </div>
      </header>
      {error ? <p className={styles.dialogError} role="alert">{error}</p> : null}

      {dialog === "create" || dialog === "rename" ? <form className={styles.dialogBody} onSubmit={(event) => {
        event.preventDefault();
        if (dialog === "create") onCreate(name);
        else if (activeItem) onRename(activeItem, name);
      }}>
        <label htmlFor="files-item-name">{dialog === "create" ? "Folder name" : "New name"}</label>
        {dialog === "rename" && activeItem ? <RenameInput id="files-item-name" originalName={activeItem.name} kind={activeItem.kind} value={name} onChange={setName} disabled={busy} /> : <input id="files-item-name" autoFocus maxLength={255} value={name} onChange={(event) => setName(event.target.value)} required />}
        <div className={styles.dialogFooter}><button type="button" onClick={closeDialog}>Cancel</button><button type="submit" className={styles.primaryAction} disabled={busy || !name.trim() || (dialog === "rename" && name.trim() === activeItem?.name)}>{busy ? "Saving…" : dialog === "create" ? "Create folder" : "Save name"}</button></div>
      </form> : null}

      {dialog === "folder-color" && activeItem?.kind === "folder" ? <FolderColorEditor
        folder={activeItem}
        busy={busy}
        onCancel={closeDialog}
        onSave={(color) => onUpdateFolderColor(activeItem, color)}
      /> : null}

      {dialog === "move" ? <div className={classes(styles.dialogBody, styles.moveDialogBody)}>
        <div className={styles.moveSummary}><span className={styles.moveSummaryIcon}><Files aria-hidden="true" /></span><div><strong>{moveItems.length} {moveItems.length === 1 ? "item" : "items"} selected</strong><span>Choose a destination in My Drive.</span></div></div>
        <nav className={styles.moveBreadcrumbs} aria-label="Destination location">
          {currentPath.map((crumb, index) => <span key={(crumb.id ?? "root") + "-" + index} className={styles.moveCrumbGroup}>{index ? <ChevronRight aria-hidden="true" /> : null}<button type="button" aria-current={index === currentPath.length - 1 ? "location" : undefined} onClick={() => { setCurrentFolderId(crumb.id); setTargetId(crumb.id); }}>{index === 0 ? <HardDrive aria-hidden="true" /> : <Folder aria-hidden="true" />}{crumb.name}</button></span>)}
        </nav>
        <div className={styles.moveToolbar}><label className={styles.moveSearch}><Search aria-hidden="true" /><input type="search" value={moveSearch} onChange={(event) => setMoveSearch(event.target.value)} placeholder="Find a destination folder" aria-label="Find a destination folder" /></label><button type="button" className={styles.secondaryAction} onClick={() => setShowCreateFolder((value) => !value)}><FolderPlus aria-hidden="true" />New folder</button></div>
        {showCreateFolder ? <form className={styles.moveCreateForm} onSubmit={(event) => { event.preventDefault(); if (newFolderName.trim()) createDestinationMutation.mutate({ folderName: newFolderName, destinationId: currentFolderId }); }}><label className={styles.srOnly} htmlFor="move-create-folder">New folder name</label><input id="move-create-folder" value={newFolderName} onChange={(event) => setNewFolderName(event.target.value)} maxLength={255} placeholder={"Create inside " + (currentPath.at(-1)?.name ?? "My Drive")} required /><button type="submit" className={styles.primaryAction} disabled={createDestinationMutation.isPending || !newFolderName.trim()}>{createDestinationMutation.isPending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Check aria-hidden="true" />}Create</button></form> : null}
        <button type="button" className={classes(styles.moveCurrentTarget, targetId === currentFolderId && styles.moveTargetSelected)} aria-pressed={targetId === currentFolderId} onClick={() => setTargetId(currentFolderId)}><span className={styles.moveTargetGlyph}>{currentFolderId ? <FolderOpen aria-hidden="true" /> : <HardDrive aria-hidden="true" />}</span><span><strong>{currentFolderId ? currentPath.at(-1)?.name : "My Drive"}</strong><small>{targetId === currentFolderId ? "Selected destination" : "Move directly into this location"}</small></span><span className={styles.moveTargetCheck}>{targetId === currentFolderId ? <CheckCircle2 aria-label="Selected" /> : null}</span></button>
        <div className={styles.moveFolderList} aria-label="Folders in this location">
          {folders.isPending ? <div className={styles.dialogLoading} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Loading your folders…</div> : folders.isError ? <div className={styles.dialogInlineError} role="alert"><p>{readableError(folders.error)}</p><button type="button" onClick={() => void folders.refetch()}>Try again</button></div> : visibleFolders.length ? visibleFolders.map((folder) => <div className={classes(styles.moveFolderRow, targetId === folder.id && styles.moveTargetSelected)} key={folder.id}><button type="button" className={styles.moveFolderSelect} aria-pressed={targetId === folder.id} onClick={() => setTargetId(folder.id)}><ColorfulFolderIcon size={28} /><span><strong title={folder.name}>{folder.name}</strong><small>{targetId === folder.id ? "Selected destination" : "Select as destination"}</small></span>{targetId === folder.id ? <CheckCircle2 aria-label="Selected" /> : null}</button><button type="button" className={styles.moveFolderOpen} onClick={() => { setCurrentFolderId(folder.id); setTargetId(folder.id); setMoveSearch(""); }} aria-label={"Open " + folder.name} title={"Browse " + folder.name}><ChevronRight aria-hidden="true" /></button></div>) : <div className={styles.moveEmpty}>{moveSearch ? "No matching folders in this location." : "No subfolders in this location."}</div>}
        </div>
        <footer className={styles.dialogFooter}><span className={styles.moveDestinationLabel}>Destination <strong title={destinationName}>{destinationName}</strong></span><div><button type="button" onClick={closeDialog}>Cancel</button><button type="button" className={styles.primaryAction} disabled={busy || folders.isPending || folders.isError || createDestinationMutation.isPending || alreadyInDestination} onClick={() => onMove(moveItems, targetId)}>{busy ? <><LoaderCircle className={styles.spinner} aria-hidden="true" />Moving…</> : <><FolderInput aria-hidden="true" />Move here</>}</button></div></footer>
      </div> : null}

      {dialog === "trash" ? <div className={styles.dialogBody}><p>Move {itemsToTrash.length} {itemsToTrash.length === 1 ? "item" : "items"} to Trash? You can restore them later.</p><div className={styles.dialogFooter}><button type="button" onClick={closeDialog}>Cancel</button><button type="button" className={styles.dangerConfirm} disabled={busy || !itemsToTrash.length} onClick={() => onTrash(itemsToTrash)}>Move to Trash</button></div></div> : null}

      {dialog === "details" && activeItem ? <div className={styles.dialogBody}>
        <div className={styles.detailsHero}>
          {/* Private media must load in the browser; the image optimizer does not forward session cookies. */}
          <div className={styles.detailsPreview}>{activeItem.kind === "folder" ? <ColorfulFolderIcon size={66} /> : fallbackImageUrl && !imageFailed ? <img src={fallbackImageUrl} alt={activeItem.name} width={124} height={94} onError={() => setImageFailed(true)} /> : <FileText aria-hidden="true" />}</div>
          <div className={styles.detailsHeroCopy}>
            <div className={styles.detailsNameLine}><h3 title={detail?.name ?? activeItem.name}>{detail?.name ?? activeItem.name}</h3><button type="button" className={styles.copyAction} onClick={() => void copyText(detail?.name ?? activeItem.name, "name", "Name")} aria-label="Copy item name" title="Copy item name">{copiedValue === "name" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button></div>
            <p>{activeItem.kind === "folder" ? "Folder" : (detail?.extension || activeItem.name.split(".").pop() || "File").replace(/^\./, "").toUpperCase() + " file"}{activeItem.kind === "file" && detail?.size != null ? " · " + formatFileSize(detail.size) : ""}</p>
            <div className={styles.detailsBadges}><span className={styles.sourceBadgeWrap}><SourceBadge source={activeItem.source} compact /></span>{starredIds.has(activeItem.id) ? <span className={classes(styles.detailBadge, styles.starBadge)}><Star aria-hidden="true" fill="currentColor" />Starred</span> : null}{detail?.isPasswordProtected ? <span className={styles.detailBadge}><ShieldCheck aria-hidden="true" />Protected</span> : null}{detail?.isTrashed ? <span className={classes(styles.detailBadge, styles.trashBadge)}>In Trash</span> : null}</div>
          </div>
          {details.isPending ? <span className={styles.detailsLoading}><LoaderCircle className={styles.spinner} aria-label="Loading details" /></span> : null}
        </div>
        {details.isError ? <p className={styles.dialogInlineError} role="alert">{readableError(details.error)}</p> : null}
        <div className={styles.detailsActions}>
          {activeItem.kind === "folder" ? <button type="button" className={styles.primaryAction} onClick={() => { closeDialog(); onNavigate(activeItem.id); }}><FolderOpen aria-hidden="true" />Open folder</button> : <button type="button" className={styles.primaryAction} onClick={() => onItemAction("preview", activeItem)}><Eye aria-hidden="true" />Preview</button>}
          <button type="button" className={styles.secondaryAction} onClick={() => onItemAction("download", activeItem)}><Download aria-hidden="true" />{activeItem.kind === "folder" ? "Download ZIP" : "Download"}</button>
          <button type="button" className={styles.secondaryAction} onClick={() => onItemAction("share", activeItem)}><Share2 aria-hidden="true" />Share</button>
          {!detail?.isTrashed ? <button type="button" className={styles.secondaryAction} onClick={() => onItemAction("move", activeItem)}><FolderInput aria-hidden="true" />Move</button> : null}
          <button type="button" className={classes(styles.secondaryAction, starredIds.has(activeItem.id) && styles.starActionActive)} onClick={() => onItemAction("star", activeItem)} aria-pressed={starredIds.has(activeItem.id)}><Star aria-hidden="true" fill={starredIds.has(activeItem.id) ? "currentColor" : "none"} />{starredIds.has(activeItem.id) ? "Starred" : "Add to Starred"}</button>
        </div>
        <section className={styles.detailsSection} aria-labelledby="details-information-title"><h3 id="details-information-title"><Info aria-hidden="true" />{activeItem.kind === "folder" ? "Folder information" : "File information"}</h3>
          <dl className={styles.detailsGrid}>
            <div><dt>Type</dt><dd>{activeItem.kind === "folder" ? "Folder" : (detail?.extension || activeItem.name.split(".").pop() || "File").replace(/^\./, "").toUpperCase() + " file"}</dd></div>
            <div><dt>Size</dt><dd>{detail?.size != null ? formatFileSize(detail.size) + " (" + formatByteCount(detail.size) + " bytes)" : "Loading size…"}</dd></div>
            {activeItem.kind === "folder" ? <div><dt>Contents</dt><dd>{detail ? (detail.folderCount ?? 0) + ((detail.folderCount ?? 0) === 1 ? " folder" : " folders") + " · " + (detail.fileCount ?? 0) + ((detail.fileCount ?? 0) === 1 ? " file" : " files") : details.isPending ? "Loading contents…" : "—"}</dd></div> : null}
            <div className={styles.detailPathRow}><dt>Location</dt><dd><span className={styles.detailPath} title={fullPath}>{detail?.pathTrail?.length ? detail.pathTrail.map((crumb, index) => <span className={styles.detailPathPart} key={(crumb.id ?? "root") + "-" + index}>{index ? <ChevronRight aria-hidden="true" /> : null}<button type="button" onClick={() => { closeDialog(); onNavigate(crumb.id); }}>{crumb.name}</button></span>) : <span>{fullPath}</span>}<span className={styles.detailPathPart}><ChevronRight aria-hidden="true" /><strong>{activeItem.name}</strong></span></span><button type="button" className={styles.copyAction} onClick={() => void copyText(fullPath, "path", "Path")} aria-label="Copy full path" title="Copy full path">{copiedValue === "path" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}</button></dd></div>
            {detail?.createdAt ? <div><dt>Created</dt><dd><time dateTime={detail.createdAt}>{formatModifiedAt(detail.createdAt)}</time></dd></div> : null}
            <div><dt>Modified</dt><dd><time dateTime={detail?.updatedAt ?? activeItem.modifiedAt}>{formatModifiedAt(detail?.updatedAt ?? activeItem.modifiedAt)}</time></dd></div>
            <div><dt>Storage</dt><dd className={styles.detailStorage}><SourceBadge source={activeItem.source} />{detail?.source ?? "MeghVault"}</dd></div>
          </dl>
        </section>
        <section className={styles.detailsSection} aria-labelledby="details-access-title"><h3 id="details-access-title"><Users aria-hidden="true" />Access &amp; permissions</h3>
          {detail?.sharing ? <div className={styles.accessSummary}><span className={detail.sharing.isShared ? styles.accessIndicatorShared : styles.accessIndicatorPrivate} aria-hidden="true" /><div><strong>{detail.sharing.isShared ? "Shared access" : "Private to you"}</strong><p>{detail.sharing.isShared ? (detail.sharing.collaboratorsCount ?? 0) + " collaborators" + (detail.sharing.isPublic ? " · Link sharing enabled" : "") : "Only you can access this " + (activeItem.kind === "folder" ? "folder." : "file.")}</p></div><button type="button" className={styles.secondaryAction} onClick={() => onItemAction("share", activeItem)}><Share2 aria-hidden="true" />Manage</button></div> : <div className={styles.accessSummary}><span className={styles.accessIndicatorPrivate} aria-hidden="true" /><div><strong>{details.isPending ? "Checking access…" : "Access details unavailable"}</strong><p>Open sharing settings to review who can access this item.</p></div><button type="button" className={styles.secondaryAction} onClick={() => onItemAction("share", activeItem)}><Share2 aria-hidden="true" />Share</button></div>}
        </section>
        {detail?.recentActivities?.length ? <section className={styles.detailsSection} aria-labelledby="details-activity-title"><h3 id="details-activity-title"><CalendarDays aria-hidden="true" />Recent activity</h3><ol className={styles.activityList}>{detail.recentActivities.map((activity) => <li key={activity.id}><span className={styles.activityMarker} aria-hidden="true" /><div><strong>{activityLabel(activity.action)}</strong><time dateTime={activity.createdAt}>{formatModifiedAt(activity.createdAt)}</time></div></li>)}</ol></section> : null}
      </div> : null}

      {dialog === "share" && activeItem ? <div className={classes(styles.dialogBody, styles.shareDialogBody)} data-share-dialog-body>
        <div className={styles.shareResource}><span className={styles.shareResourceIcon}>{activeItem.kind === "folder" ? <Folder aria-hidden="true" /> : <FileText aria-hidden="true" />}</span><div><strong title={activeItem.name}>{activeItem.name}</strong><span>{activeItem.kind === "folder" ? "Folder" : "File"} · <SourceBadge source={activeItem.source} /></span></div></div>
        {share.isPending ? <div className={styles.dialogLoading} role="status"><LoaderCircle className={styles.spinner} aria-hidden="true" />Loading access settings…</div> : null}
        {shareError ? <div className={styles.dialogInlineError} role="alert"><p>{shareError}</p><button type="button" onClick={() => void share.refetch()}>Try again</button></div> : null}
        {share.data ? <>
          <div className={styles.shareTabs} aria-label="Sharing settings"><button type="button" aria-pressed={shareTab === "people"} onClick={() => setShareTab("people")}>People with access <span>{share.data.collaborators.length + (share.data.owner ? 1 : 0)}</span></button><button type="button" aria-pressed={shareTab === "link"} onClick={() => setShareTab("link")}>Share link</button></div>
          {shareTab === "people" ? <div className={styles.sharePeoplePanel}>
            {share.data.isOwner ? <>
              <div className={styles.shareInvitePanel}><div><h3><UserPlus aria-hidden="true" />Add people</h3><p>Enter a full email address to find one registered account.</p></div><label className={styles.shareSearch}><Search aria-hidden="true" /><input type="search" maxLength={254} value={userSearch} onChange={(event) => setUserSearch(event.target.value)} placeholder="Enter a full email address" aria-label="Search registered users by full email address" /></label>
                <div className={styles.shareResultList} aria-live="polite">
                  {!canSearchUsers ? <p className={styles.shareEmpty}>Enter a full email address to search.</p> : normalizedUserSearch !== debouncedUserSearch || shareUsers.isPending ? <p className={styles.shareEmpty}>Searching for this account…</p> : shareUsers.isError ? <div className={styles.dialogInlineError} role="alert"><p>{readableError(shareUsers.error)}</p><button type="button" onClick={() => void shareUsers.refetch()}>Try again</button></div> : shareUsers.data?.length ? shareUsers.data.map((user) => <button type="button" key={user.id} className={classes(styles.shareUserOption, selectedUserIds.has(user.id) && styles.shareUserSelected)} aria-pressed={selectedUserIds.has(user.id)} disabled={user.isCollaborator} onClick={() => setSelectedUserIds((current) => { const next = new Set(current); if (next.has(user.id)) next.delete(user.id); else if (next.size < 20) next.add(user.id); return next; })}><span className={styles.personAvatar}>{user.avatar ? <img src={user.avatar} alt="" width={34} height={34} onError={(event) => { event.currentTarget.hidden = true; }} /> : user.name.charAt(0).toUpperCase()}</span><span className={styles.shareUserCopy}><strong>{user.name}</strong><small>{user.email}</small></span><span className={styles.shareUserState}>{user.isCollaborator ? "Has access" : selectedUserIds.has(user.id) ? "Selected" : "Add"}</span></button>) : <p className={styles.shareEmpty}>No registered account matches this email.</p>}
                </div>
                <div className={styles.shareInviteFooter}><span className={styles.sharePermissionLabel}>Permission</span><ThemeDropdown<"viewer" | "collaborator"> label="Invite permission" value={selectedRole} options={[{ value: "viewer", label: "Viewer · can view" }, { value: "collaborator", label: "Editor · can edit" }]} onChange={setSelectedRole} /><button type="button" className={styles.primaryAction} disabled={!selectedUserIds.size || shareBusy} onClick={() => activeItem && inviteMutation.mutate({ userIds: [...selectedUserIds], role: selectedRole })}>{inviteMutation.isPending ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Share2 aria-hidden="true" />}{inviteMutation.isPending ? "Sharing…" : "Share" + (selectedUserIds.size ? " (" + selectedUserIds.size + ")" : "")}</button></div>
              </div>
            </> : <p className={styles.shareReadOnly}>Only the item owner can invite people or change permissions.</p>}
            <section className={styles.accessList} aria-labelledby="share-access-list-title"><h3 id="share-access-list-title">People with access</h3>{share.data.owner ? <div className={styles.accessPerson}><span className={styles.personAvatar}>{share.data.owner.avatar ? <img src={share.data.owner.avatar} alt="" width={34} height={34} onError={(event) => { event.currentTarget.hidden = true; }} /> : (share.data.owner.name ?? "O").charAt(0).toUpperCase()}</span><span className={styles.accessPersonCopy}><strong>{share.data.owner.name ?? "Owner"}{share.data.owner.isCurrentUser ? " · You" : ""}</strong><small>{share.data.owner.email}</small></span><span className={classes(styles.roleBadge, styles.ownerRole)}>Owner</span></div> : null}
              {share.data.collaborators.length ? share.data.collaborators.map((person) => <div className={styles.accessPerson} key={person.userId}><span className={styles.personAvatar}>{person.avatar ? <img src={person.avatar} alt="" width={34} height={34} onError={(event) => { event.currentTarget.hidden = true; }} /> : (person.name ?? person.email ?? "U").charAt(0).toUpperCase()}</span><span className={styles.accessPersonCopy}><strong>{person.name ?? person.email ?? "Collaborator"}{person.isCurrentUser ? " · You" : ""}</strong><small>{person.email}</small></span>{share.data.isOwner ? <><ThemeDropdown<"viewer" | "collaborator"> label={"Permission for " + (person.name ?? person.email ?? "collaborator")} value={person.role === "editor" ? "collaborator" : person.role} disabled={shareBusy} options={[{ value: "viewer", label: "Viewer" }, { value: "collaborator", label: "Editor" }]} onChange={(role) => roleMutation.mutate({ userId: person.userId, role })} /><button type="button" className={styles.removeAccess} aria-label={"Remove access for " + (person.name ?? person.email ?? "collaborator")} disabled={shareBusy} onClick={() => removeMutation.mutate(person.userId)}><X aria-hidden="true" /></button></> : <span className={styles.roleBadge}>{person.role === "collaborator" || person.role === "editor" ? "Editor" : "Viewer"}</span>}</div>) : <p className={styles.shareEmpty}>No one else has access yet.</p>}</section>
          </div> : <div className={styles.shareLinkPanel}>
            <section className={styles.linkStatusCard}><span className={styles.linkStatusIcon}><Globe2 aria-hidden="true" /></span><div><strong>Link access</strong><p>{share.data.linkSettings.isEnabled ? "People with the link can open this item according to the access rules below." : "Link access is currently turned off."}</p></div><ShareSwitch label="Enable share link" checked={share.data.linkSettings.isEnabled} disabled={!share.data.isOwner || linkMutation.isPending} onChange={(isEnabled) => linkMutation.mutate({ isEnabled })} /></section>
            {share.data.linkSettings.isEnabled && share.data.linkSettings.shareToken ? <div className={styles.shareLinkCopy}><Link2 aria-hidden="true" /><span title={shareUrl}>{shareUrl || "/share/" + share.data.linkSettings.shareToken}</span><button type="button" className={styles.secondaryAction} onClick={() => void copyText(window.location.origin + "/share/" + share.data!.linkSettings.shareToken, "link", "Share link")}><Copy aria-hidden="true" />{copiedValue === "link" ? "Copied" : "Copy link"}</button></div> : null}
            <div className={styles.linkOptionsGrid}>
              <div className={styles.linkOption}><span><Globe2 aria-hidden="true" /><strong>Who can open</strong></span><ThemeDropdown<"restricted" | "public"> label="Who can open this link" value={share.data.linkSettings.visibility ?? "restricted"} disabled={!share.data.isOwner || linkMutation.isPending} options={[{ value: "restricted", label: "Invited people only" }, { value: "public", label: "Anyone with the link" }]} onChange={(visibility) => linkMutation.mutate({ visibility })} /></div>
              <div className={styles.linkOption}><span><CalendarDays aria-hidden="true" /><strong>Link expires</strong></span><ThemeDropdown<ExpirationOption> label="Link expiration" value={linkExpiration} disabled={!share.data.isOwner || linkMutation.isPending} options={expirationOptions.map(({ value, label }) => ({ value, label: value === "never" ? "Never" : "In " + label }))} onChange={(value) => { setLinkExpirationOverride(value); linkMutation.mutate({ expirationOption: value }); }} /></div>
            </div>
            <div className={styles.downloadPermission}><span><Download aria-hidden="true" /><span><strong>Allow downloads</strong><small>People with the link can download this item.</small></span></span><ShareSwitch label="Allow downloads for this link" checked={share.data.linkSettings.allowDownload ?? true} disabled={!share.data.isOwner || linkMutation.isPending} onChange={(allowDownload) => linkMutation.mutate({ allowDownload })} /></div>
            <section className={styles.passwordSection}><div><span className={styles.linkStatusIcon}><LockKeyhole aria-hidden="true" /></span><div><strong>Access password</strong><p>{share.data.linkSettings.isPasswordProtected ? "A password is required to open the link." : "Add an extra layer of protection to the link."}</p></div></div>{share.data.isOwner ? <div className={styles.passwordActions}>{share.data.linkSettings.isPasswordProtected ? <button type="button" className={styles.secondaryAction} disabled={linkMutation.isPending} onClick={() => linkMutation.mutate({ isPasswordProtected: false })}>Turn off</button> : null}<button type="button" className={styles.secondaryAction} disabled={linkMutation.isPending} onClick={() => setEditingPassword((value) => !value)}>{share.data.linkSettings.hasPassword ? "Change password" : "Set password"}</button></div> : null}{editingPassword && share.data.isOwner ? <form className={styles.passwordForm} onSubmit={(event) => { event.preventDefault(); if (linkPassword.trim().length >= 8) linkMutation.mutate({ securityKey: linkPassword.trim(), isPasswordProtected: true }); }}><label htmlFor="share-link-password">{share.data.linkSettings.hasPassword ? "New password" : "Password"}</label><input id="share-link-password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required value={linkPassword} onChange={(event) => setLinkPassword(event.target.value)} placeholder="At least 8 characters" /><button type="submit" className={styles.primaryAction} disabled={linkMutation.isPending || linkPassword.trim().length < 8}>{linkMutation.isPending ? "Saving…" : "Save password"}</button></form> : null}</section>
            {!share.data.isOwner ? <p className={styles.shareReadOnly}>Only the owner can change link settings.</p> : null}
          </div>}
        </> : null}
      </div> : null}

      {dialog === "preview" && activeItem?.kind === "file" ? <div className={styles.previewBody}>
        {!isPreviewable(activeItem.name) ? <p>Preview is unavailable for this file type. Download it to open the file.</p> : null}
        {access.isPending && isPreviewable(activeItem.name) ? <PreviewSkeleton variant={isImage(activeItem.name)||isVideo(activeItem.name)||isAudio(activeItem.name)?"media":"document"}/> : null}
        {access.isError ? <p role="alert">{readableError(access.error)}</p> : null}
        {directUrl && (isImage(activeItem.name)||isVideo(activeItem.name)||isAudio(activeItem.name)) ? <MediaPreview key={`${directUrl}:${activeItem.name}`} url={directUrl} name={activeItem.name} kind={isImage(activeItem.name)?"image":isVideo(activeItem.name)?"video":"audio"}/> : null}
        {directUrl && documentPreviewKind(activeItem.name) ? <DocumentPreview url={directUrl} name={activeItem.name} /> : null}
        <div className={styles.dialogFooter}><button type="button" onClick={() => onItemAction("download", activeItem)}><Download aria-hidden="true" />Download</button><a href={directUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" />Open in browser</a></div>
      </div> : null}
    </section>
  </div>, document.body);
}
