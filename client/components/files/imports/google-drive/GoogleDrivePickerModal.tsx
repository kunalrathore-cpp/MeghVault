
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronRight, CloudDownload, Folder, LoaderCircle, Search, ShieldAlert, Unplug, X } from "lucide-react";
import { FileIcon } from "react-file-icon";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { listGoogleDriveFiles, type GoogleDriveFile } from "@/lib/api/integrations/google-drive/google-drive";
import { SourceBadge } from "../../SourceBadge";
import styles from "./GoogleDrivePickerModal.module.css";

type Breadcrumb = { id: string; name: string };
type GoogleDrivePickerModalProps = {
  isOpen: boolean;
  accountEmail: string | null;
  onClose: () => void;
  onImport: (items: readonly GoogleDriveFile[]) => void;
  onOpenOfficialPicker: () => void;
  isOpeningOfficialPicker: boolean;
  onDisconnect: () => void;
  isDisconnecting: boolean;
};

const folderMimeType = "application/vnd.google-apps.folder";
const subscribeToHydration = () => () => undefined;
const getClientMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function formatDriveSize(value?: string) {
  if (!value) return "";
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let size = bytes / 1024;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }
  return (size >= 10 ? size.toFixed(0) : size.toFixed(1)) + " " + units[unitIndex];
}

function formatDriveDate(value?: string) {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function readableError(error: unknown) {
  return error instanceof Error ? error.message : "Google Drive could not load this folder.";
}

export function GoogleDrivePickerModal({
  isOpen,
  accountEmail,
  onClose,
  onImport,
  onOpenOfficialPicker,
  isOpeningOfficialPicker,
  onDisconnect,
  isDisconnecting,
}: GoogleDrivePickerModalProps) {
  const mounted = useSyncExternalStore(subscribeToHydration, getClientMountedSnapshot, getServerMountedSnapshot);
  const [currentFolder, setCurrentFolder] = useState<Breadcrumb>({ id: "root", name: "My Drive" });
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([{ id: "root", name: "My Drive" }]);
  const [searchInput, setSearchInput] = useState("");
  const [activeSearch, setActiveSearch] = useState("");
  const [selectedItems, setSelectedItems] = useState<Map<string, GoogleDriveFile>>(() => new Map());
  const [showPickerNotice, setShowPickerNotice] = useState(true);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const listing = useInfiniteQuery({
    queryKey: ["google-drive", "files", currentFolder.id, activeSearch],
    queryFn: ({ pageParam, signal }) => listGoogleDriveFiles({
      folderId: currentFolder.id,
      search: activeSearch,
      pageToken: pageParam,
    }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextPageToken ?? undefined,
    enabled: isOpen,
    retry: 1,
  });

  const items = useMemo(
    () => listing.data?.pages.flatMap((page) => page.files) ?? [],
    [listing.data?.pages],
  );
  const { folders, files } = useMemo(() => ({
    folders: items.filter((item) => item.mimeType === folderMimeType),
    files: items.filter((item) => item.mimeType !== folderMimeType),
  }), [items]);
  const allVisibleSelected = items.length > 0 && items.every((item) => selectedItems.has(item.id));
  const selectedCount = selectedItems.size;

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const panel = closeButtonRef.current?.closest<HTMLElement>("[role='dialog']");
      const focusable = panel
        ? [...panel.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), [href], [tabindex='0']")]
        : [];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (document.activeElement instanceof HTMLElement) previousFocusRef.current?.focus();
    };
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  const toggleItem = (item: GoogleDriveFile) => {
    setSelectedItems((current) => {
      const next = new Map(current);
      if (next.has(item.id)) next.delete(item.id);
      else next.set(item.id, item);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedItems((current) => {
      const next = new Map(current);
      if (allVisibleSelected) items.forEach((item) => next.delete(item.id));
      else items.forEach((item) => next.set(item.id, item));
      return next;
    });
  };

  const openFolder = (folder: GoogleDriveFile) => {
    const crumb = { id: folder.id, name: folder.name };
    setCurrentFolder(crumb);
    setBreadcrumbs((current) => [...current, crumb]);
    setSearchInput("");
    setActiveSearch("");
  };

  const navigateToBreadcrumb = (index: number) => {
    const nextBreadcrumbs = breadcrumbs.slice(0, index + 1);
    const crumb = nextBreadcrumbs.at(-1);
    if (!crumb) return;
    setBreadcrumbs(nextBreadcrumbs);
    setCurrentFolder(crumb);
    setSearchInput("");
    setActiveSearch("");
  };

  const submitSearch = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setActiveSearch(searchInput.trim().slice(0, 200));
  };

  const portal = createPortal(
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="drive-picker-title" data-radius-surface="panel" data-glass-appearance="custom">
        <header className={styles.header}>
          <div className={styles.titleGroup}>
            <span className={styles.driveMark} aria-hidden="true"><SourceBadge source="google-drive" compact /></span>
            <div>
              <h2 id="drive-picker-title">Select from Google Drive</h2>
              <p>{accountEmail || "Choose files and folders to add to MeghVault."}</p>
            </div>
          </div>
          <div className={styles.headerActions}>
            <button className={styles.disconnectButton} type="button" onClick={onDisconnect} disabled={isDisconnecting || isOpeningOfficialPicker} aria-label={isDisconnecting ? "Disconnecting Google Drive" : "Disconnect Google Drive"} title="Disconnect Google Drive and clear saved connection">
              {isDisconnecting ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Unplug aria-hidden="true" />}
            </button>
            <button className={styles.officialPickerButton} type="button" onClick={onOpenOfficialPicker} disabled={isOpeningOfficialPicker || isDisconnecting} aria-label="Open Google Official Picker" title="Open Google’s official Drive picker">
              <SourceBadge source="google-drive" compact />
              <span>{isOpeningOfficialPicker ? "Opening Picker…" : "Google Official Picker"}</span>
            </button>
            <button ref={closeButtonRef} className={styles.iconButton} type="button" onClick={onClose} aria-label="Close Google Drive picker"><X /></button>
          </div>
        </header>

        {showPickerNotice ? <div className={styles.pickerNotice}>
          <ShieldAlert aria-hidden="true" />
          <p><strong>Using Brave?</strong> If Google’s picker stays blank, lower Shields for this site and try again.</p>
          <button className={styles.dismissNotice} type="button" onClick={() => setShowPickerNotice(false)} aria-label="Dismiss browser tip"><X /></button>
        </div> : null}

        <div className={styles.toolbar}>
          <nav className={styles.breadcrumbs} aria-label="Google Drive folder path">
            {breadcrumbs.length > 1 ? <button className={styles.backButton} type="button" onClick={() => navigateToBreadcrumb(breadcrumbs.length - 2)} aria-label="Go to parent folder"><ArrowLeft /></button> : null}
            {breadcrumbs.map((crumb, index) => <span className={styles.crumb} key={crumb.id}>
              {index > 0 ? <ChevronRight aria-hidden="true" /> : null}
              <button type="button" className={index === breadcrumbs.length - 1 ? styles.activeCrumb : ""} aria-current={index === breadcrumbs.length - 1 ? "page" : undefined} onClick={() => navigateToBreadcrumb(index)}>{index === 0 ? "My Drive" : crumb.name}</button>
            </span>)}
          </nav>
          <form className={styles.search} onSubmit={submitSearch}>
            <Search aria-hidden="true" />
            <input type="search" value={searchInput} maxLength={200} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search Google Drive" aria-label="Search Google Drive" />
            {searchInput ? <button type="button" className={styles.clearSearch} onClick={() => { setSearchInput(""); setActiveSearch(""); }} aria-label="Clear search"><X /></button> : null}
          </form>
        </div>

        <div className={styles.selectionBar}>
          <button className={styles.selectAll} type="button" onClick={toggleAllVisible} disabled={!items.length || listing.isPending}>
            <span className={allVisibleSelected ? styles.checkedBox : styles.checkbox}>{allVisibleSelected ? <Check /> : null}</span>
            {allVisibleSelected ? "Deselect all" : "Select all"}
          </button>
          <span className={styles.itemCount} aria-live="polite">
            {listing.isPending ? "Loading Google Drive…" : activeSearch ? items.length + " result(s)" : folders.length + " folder(s), " + files.length + " file(s)"}
          </span>
        </div>

        <div className={styles.content} aria-busy={listing.isPending || listing.isFetchingNextPage}>
          {listing.isPending ? <div className={styles.state}><LoaderCircle className={styles.spinner} /><strong>Loading your Google Drive</strong><span>Getting the items in this folder…</span></div> : null}
          {listing.isError ? <div className={styles.state} role="alert"><strong>Could not load Google Drive</strong><span>{readableError(listing.error)}</span><span>If you removed access in your Google account, disconnect above and connect Google Drive again.</span><button type="button" className={styles.secondaryButton} disabled={isDisconnecting} onClick={() => void listing.refetch()}>Try again</button></div> : null}
          {listing.isSuccess && items.length === 0 ? <div className={styles.state}><Folder aria-hidden="true" /><strong>{activeSearch ? "No matching items" : "This folder is empty"}</strong><span>{activeSearch ? "Try a different search." : "Choose another folder or search your Drive."}</span></div> : null}
          {listing.isSuccess && items.length > 0 ? <div className={styles.itemGroups}>
            {[
              { title: "Folders", values: folders, isFolder: true },
              { title: "Files", values: files, isFolder: false },
            ].map((group) => group.values.length ? <section className={styles.itemGroup} key={group.title} aria-label={group.title}>
              <h3 className={styles.groupTitle}>{group.title}<span>{group.values.length}</span></h3>
              <div className={styles.itemList}>
                {group.values.map((item) => {
              const isFolder = group.isFolder;
              const selected = selectedItems.has(item.id);
              const size = formatDriveSize(item.size ?? undefined);
              return <article className={selected ? styles.itemSelected : styles.item} key={item.id}>
                <button className={styles.itemMain} type="button" onClick={() => isFolder ? openFolder(item) : toggleItem(item)} aria-label={isFolder ? "Open folder " + item.name : "Select file " + item.name}>
                  <span className={isFolder ? styles.folderIcon : styles.fileIcon}>{isFolder ? <Folder aria-hidden="true" /> : <FileIcon {...getFileTypeIcon(item.name)} />}</span>
                  <span className={styles.itemCopy}>
                    <strong title={item.name}>{item.name}</strong>
                    <span>{isFolder ? "Folder" : item.mimeType || "File"}{size ? " · " + size : ""}</span>
                  </span>
                  <span className={styles.itemDate}>{formatDriveDate(item.modifiedTime ?? undefined)}</span>
                  {isFolder ? <ChevronRight className={styles.itemChevron} aria-hidden="true" /> : null}
                </button>
                <label className={styles.itemSelect} aria-label={"Select " + (isFolder ? "folder " : "file ") + item.name}>
                  <input type="checkbox" checked={selected} onChange={() => toggleItem(item)} />
                  <span className={selected ? styles.checkedBox : styles.checkbox}>{selected ? <Check /> : null}</span>
                </label>
              </article>;
            })}
              </div>
            </section> : null)}
            {listing.hasNextPage ? <button className={styles.loadMore} type="button" disabled={listing.isFetchingNextPage} onClick={() => void listing.fetchNextPage()}>
              {listing.isFetchingNextPage ? <LoaderCircle className={styles.spinner} /> : null}
              {listing.isFetchingNextPage ? "Loading more…" : "Load more"}
            </button> : null}
          </div> : null}
        </div>

        <footer className={styles.footer}>
          <span className={selectedCount ? styles.selectionCount : styles.selectionHint}>
            {selectedCount ? <><Check aria-hidden="true" />{selectedCount} {selectedCount === 1 ? "item" : "items"} selected</> : "Select files or folders to import"}
          </span>
          <div>
            <button className={styles.secondaryButton} type="button" onClick={onClose}>Cancel</button>
            <button className={styles.importButton} type="button" disabled={!selectedCount || isDisconnecting} onClick={() => onImport([...selectedItems.values()])}>
              <CloudDownload aria-hidden="true" />Import selected{selectedCount ? " (" + selectedCount + ")" : ""}
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );

  return portal;
}
