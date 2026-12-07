import { useEffect, useRef, useState, type RefObject } from "react";
export const PREVIEW_ESCAPE_EVENT = "meghvault-preview-escape";
export function usePreviewFullscreen(root: RefObject<HTMLElement | null>) {
  const target = useRef<HTMLElement | null>(null);
  const alive = useRef(true);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    alive.current = true;
    const change = () => setExpanded(Boolean(target.current && (document.fullscreenElement === target.current || target.current.dataset.previewExpanded === "true")));
    const exitFallback = () => {
      if (target.current?.dataset.previewExpanded !== "true") return;
      delete target.current.dataset.previewExpanded; setExpanded(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && target.current?.dataset.previewExpanded === "true") {
        event.preventDefault(); event.stopImmediatePropagation();
        exitFallback();
      }
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("keydown", escape, true);
    const owner = root.current;
    owner?.addEventListener(PREVIEW_ESCAPE_EVENT, exitFallback);
    return () => {
      alive.current = false;
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("keydown", escape, true);
      owner?.removeEventListener(PREVIEW_ESCAPE_EVENT, exitFallback);
      if (target.current) delete target.current.dataset.previewExpanded;
      if (target.current && document.fullscreenElement === target.current) void document.exitFullscreen().catch(() => {});
    };
  }, [root]);
  async function toggle() {
    if (!root.current) return;
    const element = root.current.closest<HTMLElement>('[role="dialog"]') || root.current;
    target.current = element;
    if (document.fullscreenElement === element) { await document.exitFullscreen().catch(() => {}); return; }
    if (element.dataset.previewExpanded === "true") { delete element.dataset.previewExpanded; setExpanded(false); return; }
    if (element.requestFullscreen) {
      try {
        await element.requestFullscreen();
        if (!alive.current && document.fullscreenElement === element) await document.exitFullscreen().catch(() => {});
        return;
      } catch { /* Fill the app viewport when native fullscreen is unavailable. */ }
    }
    if (alive.current) { element.dataset.previewExpanded = "true"; setExpanded(true); }
  }
  return { expanded, toggle };
}
