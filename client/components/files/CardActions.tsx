
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Download, Eye, FilePenLine, FolderInput, Info, MoreVertical, Palette, Share2, Star, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Resource } from "@/lib/api/files";
import type { FileAction, FileSource } from "./files.types";
import { SourceBadge, sourceLabels } from "./SourceBadge";
import { useFilesUi } from "@/stores/files-ui.store";
import styles from "./MyFiles.module.css";

export type ItemAction = FileAction;

export function CardActions({ item, isStarred, source, onAction, showSource = true, showStar = true, presentation = "card" }: {
  item: Resource;
  isStarred: boolean;
  source: FileSource;
  onAction: (action: ItemAction, item: Resource) => void;
  showSource?: boolean;
  showStar?: boolean;
  presentation?: "card" | "inline";
}) {
  const menuId = useFilesUi((state) => state.menuId);
  const setMenuId = useFilesUi((state) => state.setMenuId);
  const open = menuId === item.id;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[role="menu"], [aria-haspopup="menu"]')) return;
      setMenuId(null);
    };
    window.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => window.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open, setMenuId]);
  useLayoutEffect(() => {
    if (!open) return;

    const updatePlacement = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const bounds = trigger.getBoundingClientRect();
      const menuHeight = menu.scrollHeight;
      const margin = 10;
      const viewport = window.visualViewport;
      const viewportTop = (viewport?.offsetTop ?? 0) + margin;
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight) - margin * 2;
      const viewportLeft = (viewport?.offsetLeft ?? 0) + margin;
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth) - margin * 2;
      menu.style.maxWidth = `${Math.max(0, viewportRight - viewportLeft)}px`;
      const spaceAbove = Math.max(0, bounds.top - viewportTop - 6);
      const spaceBelow = Math.max(0, viewportBottom - bounds.bottom - 6);
      const opensAbove = spaceBelow < menuHeight && spaceAbove > spaceBelow;
      const availableHeight = opensAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(0, Math.min(menuHeight, Math.max(120, availableHeight), viewportBottom - viewportTop));
      const preferredTop = opensAbove ? bounds.top - maxHeight - 6 : bounds.bottom + 6;
      const top = Math.max(viewportTop, Math.min(preferredTop, viewportBottom - maxHeight));
      menu.style.position = "fixed";
      menu.style.top = `${top}px`;
      menu.style.left = `${Math.max(viewportLeft, Math.min(bounds.right - menu.offsetWidth, viewportRight - menu.offsetWidth))}px`;
      menu.style.right = "auto";
      menu.style.bottom = "auto";
      menu.style.maxHeight = `${maxHeight}px`;
    };

    updatePlacement();
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    window.visualViewport?.addEventListener("resize", updatePlacement);
    window.visualViewport?.addEventListener("scroll", updatePlacement);
    return () => {
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
      window.visualViewport?.removeEventListener("resize", updatePlacement);
      window.visualViewport?.removeEventListener("scroll", updatePlacement);
    };
  }, [open]);
  const actions: { key: ItemAction; label: string; Icon: LucideIcon }[] = [
    { key: "preview", label: item.kind === "folder" ? "Open folder" : "Preview", Icon: Eye },
    { key: "share", label: "Share", Icon: Share2 },
    { key: "download", label: "Download", Icon: Download },
    { key: "star", label: isStarred ? "Remove from starred" : "Add to starred", Icon: Star },
    ...(item.kind === "folder" ? [{ key: "color" as const, label: "Change folder color", Icon: Palette }] : []),
    { key: "rename", label: "Rename", Icon: FilePenLine },
    { key: "move", label: "Move to…", Icon: FolderInput },
    { key: "details", label: "Details & info", Icon: Info },
    { key: "trash", label: "Move to Trash", Icon: Trash2 },
  ];
  return <>
    <div className={`${styles.cardTools} ${presentation === "inline" ? styles.cardToolsInline : ""}`}>
      {showSource ? <span className={styles.cardSource} role="img" aria-label={sourceLabels[source] + " source"}><SourceBadge source={source} compact /></span> : null}
      {showStar ? <button type="button" className={styles.cardTool} aria-label={isStarred ? "Remove from starred" : "Add to starred"} aria-pressed={isStarred} onClick={() => onAction("star", item)}><Star aria-hidden="true" fill={isStarred ? "currentColor" : "none"} /></button> : null}
      <button ref={triggerRef} type="button" className={styles.cardTool} aria-label={"More options for " + item.name} aria-expanded={open} aria-haspopup="menu" onClick={() => {
        if (open) { setMenuId(null); return; }
        setMenuId(item.id);
      }}><MoreVertical aria-hidden="true" /></button>
    </div>
    {open && typeof document !== "undefined" ? createPortal(<div ref={menuRef} className={`${styles.actionMenu} ${styles.actionMenuPortal}`} role="menu" aria-label={item.name + " actions"}>
      {actions.map(({ key, label, Icon }) => <button key={key} type="button" role="menuitem" className={key === "trash" ? styles.dangerAction : ""} onClick={() => { setMenuId(null); onAction(key, item); }}><Icon aria-hidden="true" />{label}</button>)}
    </div>, document.body) : null}
  </>;
}


