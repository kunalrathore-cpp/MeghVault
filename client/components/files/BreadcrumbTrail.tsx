
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronRight, Copy, Download, Ellipsis, Folder, FolderPlus, HardDrive, Info, Upload } from "lucide-react";
import type { DirectoryBreadcrumb } from "@/lib/api/directory";
import type { VaultFolder } from "./files.types";
import { useToastStore } from "@/stores/toast.store";
import { hasDriveItemTransfer, readDriveDragItems, type DriveDragItem } from "./drag-and-drop";
import styles from "./BreadcrumbTrail.module.css";

type Popover = "ancestors" | "actions" | null;
type VisibleCrumb =
  | { kind: "crumb"; crumb: DirectoryBreadcrumb; current: boolean; first: boolean }
  | { kind: "ancestors"; count: number };
const rootBreadcrumbs: readonly DirectoryBreadcrumb[] = [{ id: null, name: "My Drive" }];

type BreadcrumbTrailProps = {
  breadcrumbs: readonly DirectoryBreadcrumb[];
  currentFolder: VaultFolder | null;
  onNavigate: (directoryId: string | null) => void;
  onCreateFolder?: () => void;
  onUpload?: () => void;
  onDownloadCurrentFolder?: () => void;
  onShowDetails?: () => void;
  onDropItems?: (items: readonly DriveDragItem[], targetId: string | null, targetName: string) => void;
};

export function BreadcrumbTrail({ breadcrumbs, currentFolder, onNavigate, onCreateFolder, onUpload, onDownloadCurrentFolder, onShowDetails, onDropItems }: BreadcrumbTrailProps) {
  const [popover, setPopover] = useState<Popover>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const safeBreadcrumbs = breadcrumbs.length ? breadcrumbs : rootBreadcrumbs;
  const lastIndex = safeBreadcrumbs.length - 1;
  const hiddenAncestors = safeBreadcrumbs.length > 4 ? safeBreadcrumbs.slice(1, -2) : [];
  const visibleCrumbs = useMemo<VisibleCrumb[]>(() => {
    if (safeBreadcrumbs.length <= 4) {
      return safeBreadcrumbs.map((crumb, index) => ({ kind: "crumb", crumb, current: index === lastIndex, first: index === 0 }));
    }
    return [
      { kind: "crumb", crumb: safeBreadcrumbs[0], current: false, first: true },
      { kind: "ancestors", count: hiddenAncestors.length },
      { kind: "crumb", crumb: safeBreadcrumbs[lastIndex - 1], current: false, first: false },
      { kind: "crumb", crumb: safeBreadcrumbs[lastIndex], current: true, first: false },
    ];
  }, [hiddenAncestors.length, lastIndex, safeBreadcrumbs]);

  useEffect(() => {
    function closeOnOutsidePointer(event: PointerEvent) {
      const target = event.target as Node;
      if (!navRef.current?.contains(target) && !popoverRef.current?.contains(target)) setPopover(null);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setPopover(null);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useLayoutEffect(() => {
    if (!popover) return;
    const floating = popoverRef.current;
    const anchor = anchorRef.current;
    if (!floating || !anchor) return;
    const menuElement = floating;
    const anchorElement = anchor;

    function positionPopover() {
      const anchorRect = anchorElement.getBoundingClientRect();
      const inset = 12;
      const viewport = window.visualViewport;
      const viewportTop = (viewport?.offsetTop ?? 0) + inset;
      const viewportLeft = (viewport?.offsetLeft ?? 0) + inset;
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth) - inset * 2;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight) - inset * 2;
      menuElement.style.maxWidth = `${Math.max(0, viewportRight - viewportLeft)}px`;
      menuElement.style.maxHeight = `${Math.max(0, viewportBottom - viewportTop)}px`;
      const menuRect = menuElement.getBoundingClientRect();
      const left = Math.max(viewportLeft, Math.min(anchorRect.left, viewportRight - menuRect.width));
      const belowTop = anchorRect.bottom + 7;
      const preferredTop = belowTop + menuRect.height <= viewportBottom
        ? belowTop
        : anchorRect.top - menuRect.height - 7;
      const top = Math.max(viewportTop, Math.min(preferredTop, viewportBottom - menuRect.height));
      menuElement.style.left = `${left}px`;
      menuElement.style.top = `${top}px`;
      menuElement.style.visibility = "visible";
    }

    positionPopover();
    window.addEventListener("resize", positionPopover);
    window.addEventListener("scroll", positionPopover, true);
    window.visualViewport?.addEventListener("resize", positionPopover);
    window.visualViewport?.addEventListener("scroll", positionPopover);
    return () => {
      window.removeEventListener("resize", positionPopover);
      window.removeEventListener("scroll", positionPopover, true);
      window.visualViewport?.removeEventListener("resize", positionPopover);
      window.visualViewport?.removeEventListener("scroll", positionPopover);
    };
  }, [popover, safeBreadcrumbs.length, hiddenAncestors.length]);

  function navigateTo(directoryId: string | null) {
    setPopover(null);
    onNavigate(directoryId);
  }

  function handleCrumbDragOver(event: ReactDragEvent<HTMLButtonElement>, crumb: DirectoryBreadcrumb) {
    if (!onDropItems || !hasDriveItemTransfer(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
    setDropTargetKey(crumb.id ?? "root");
  }

  function handleCrumbDragLeave(event: ReactDragEvent<HTMLButtonElement>, crumb: DirectoryBreadcrumb) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    const key = crumb.id ?? "root";
    setDropTargetKey((current) => current === key ? null : current);
  }

  function handleCrumbDrop(event: ReactDragEvent<HTMLButtonElement>, crumb: DirectoryBreadcrumb) {
    if (!onDropItems || !hasDriveItemTransfer(event.dataTransfer)) return;
    event.preventDefault();
    event.stopPropagation();
    const dragged = readDriveDragItems(event.dataTransfer);
    setDropTargetKey(null);
    setPopover(null);
    if (dragged?.length) onDropItems(dragged, crumb.id, crumb.name);
  }

  function togglePopover(nextPopover: Exclude<Popover, null>, event: ReactMouseEvent<HTMLButtonElement>) {
    if (popover === nextPopover) {
      setPopover(null);
      return;
    }
    anchorRef.current = event.currentTarget;
    setPopover(nextPopover);
  }

  async function copyPath() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard access is unavailable in this browser.");
      await navigator.clipboard.writeText(safeBreadcrumbs.map((crumb) => crumb.name).join(" / "));
      showSuccess({ title: "Path copied", message: "The current folder path is on your clipboard." });
    } catch (error) {
      showError({ title: "Could not copy path", message: error instanceof Error ? error.message : "Clipboard access is unavailable." });
    } finally {
      setPopover(null);
    }
  }

  return <nav ref={navRef} className={styles.breadcrumbs} aria-label="Folder path">
    <ol className={styles.list}>
      {visibleCrumbs.map((entry, renderIndex) => {
        if (entry.kind === "ancestors") {
          return <li key="hidden-ancestors" className={styles.item}>
            <ChevronRight className={styles.separator} aria-hidden="true" />
            <div className={styles.popoverAnchor}>
              <button className={`${styles.crumbButton} ${styles.overflowButton} ${popover === "ancestors" ? styles.open : ""}`} type="button" aria-label={`Show ${entry.count} hidden ancestor folders`} title={`Show ${entry.count} hidden ancestor folders`} aria-haspopup="menu" aria-expanded={popover === "ancestors"} onClick={(event) => togglePopover("ancestors", event)}>
                <Ellipsis aria-hidden="true" />
              </button>
            </div>
          </li>;
        }

        const { crumb, current, first } = entry;
        const key = crumb.id ?? "root";
        return <li key={key} className={`${styles.item} ${current ? styles.currentItem : ""}`}>
          {renderIndex > 0 ? <ChevronRight className={styles.separator} aria-hidden="true" /> : null}
          {current ? <div className={`${styles.popoverAnchor} ${styles.currentAnchor}`}>
            <button className={styles.crumbButton + " " + styles.currentButton + (popover === "actions" ? " " + styles.open : "") + (dropTargetKey === key ? " " + styles.dropTarget : "")} type="button" aria-current="page" aria-haspopup="menu" aria-expanded={popover === "actions"} title={`${crumb.name} · Current folder options`} onClick={(event) => togglePopover("actions", event)} onDragOver={(event) => handleCrumbDragOver(event, crumb)} onDragLeave={(event) => handleCrumbDragLeave(event, crumb)} onDrop={(event) => handleCrumbDrop(event, crumb)}>
              {first ? <HardDrive aria-hidden="true" /> : <Folder aria-hidden="true" />}
              <span className={styles.label}>{crumb.name}</span>
              <ChevronDown className={`${styles.chevron} ${popover === "actions" ? styles.chevronOpen : ""}`} aria-hidden="true" />
            </button>
          </div> : <button className={styles.crumbButton + " " + styles.ancestorButton + (dropTargetKey === key ? " " + styles.dropTarget : "")} type="button" title={`Go to ${crumb.name}`} onClick={() => navigateTo(crumb.id)} onDragOver={(event) => handleCrumbDragOver(event, crumb)} onDragLeave={(event) => handleCrumbDragLeave(event, crumb)} onDrop={(event) => handleCrumbDrop(event, crumb)}>
            {first ? <HardDrive aria-hidden="true" /> : <Folder aria-hidden="true" />}
            <span className={styles.label}>{crumb.name}</span>
          </button>}
        </li>;
      })}
    </ol>
    {popover && typeof document !== "undefined" ? createPortal(popover === "ancestors"
      ? <div ref={popoverRef} className={`${styles.popover} ${styles.ancestorPopover}`} style={{ visibility: "hidden" }} role="menu" aria-label="Ancestor folders">
          <p className={styles.popoverHeading}>Ancestor folders</p>
          <div className={styles.ancestorList}>{hiddenAncestors.map((crumb) => <button key={crumb.id ?? "root"} className={styles.menuItem} type="button" role="menuitem" title={crumb.name} onClick={() => navigateTo(crumb.id)} onDragOver={(event) => handleCrumbDragOver(event, crumb)} onDragLeave={(event) => handleCrumbDragLeave(event, crumb)} onDrop={(event) => handleCrumbDrop(event, crumb)}><Folder aria-hidden="true" /><span>{crumb.name}</span></button>)}</div>
        </div>
      : <div ref={popoverRef} className={`${styles.popover} ${styles.actionsPopover}`} style={{ visibility: "hidden" }} role="menu" aria-label={`${safeBreadcrumbs[lastIndex].name} folder actions`}>
          <div className={styles.menuHeader}><strong title={safeBreadcrumbs[lastIndex].name}>{safeBreadcrumbs[lastIndex].name}</strong><span>{lastIndex === 0 ? "Drive" : "Folder"}</span></div>
          {currentFolder && onShowDetails ? <button className={styles.menuItem} type="button" role="menuitem" onClick={() => { setPopover(null); onShowDetails(); }}><Info aria-hidden="true" /><span>Folder details &amp; info</span></button> : null}
          {onCreateFolder ? <button className={styles.menuItem} type="button" role="menuitem" onClick={() => { setPopover(null); onCreateFolder(); }}><FolderPlus aria-hidden="true" /><span>New subfolder</span></button> : null}
          {onUpload ? <button className={styles.menuItem} type="button" role="menuitem" onClick={() => { setPopover(null); onUpload(); }}><Upload aria-hidden="true" /><span>Upload files here</span></button> : null}
          {currentFolder && onDownloadCurrentFolder ? <button className={styles.menuItem} type="button" role="menuitem" onClick={() => { setPopover(null); onDownloadCurrentFolder(); }}><Download aria-hidden="true" /><span>Download this folder (.zip)</span></button> : null}
          <div className={styles.menuDivider} />
          <button className={styles.menuItem} type="button" role="menuitem" onClick={() => void copyPath()}><Copy aria-hidden="true" /><span>Copy folder path</span></button>
        </div>, document.body) : null}
  </nav>;
}

