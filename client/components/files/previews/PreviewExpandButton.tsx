import type { RefObject } from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { usePreviewFullscreen } from "./usePreviewFullscreen";
export function PreviewExpandButton({ panel, className }: { panel: RefObject<HTMLElement | null>; className?: string }) {
  const { expanded, toggle } = usePreviewFullscreen(panel);
  const label = expanded ? "Exit expanded preview" : "Expand preview";
  return <button type="button" className={className} aria-label={label} title={label} aria-pressed={expanded} onClick={() => { void toggle(); }}>
    {expanded ? <Minimize2 aria-hidden="true"/> : <Maximize2 aria-hidden="true"/>}
  </button>;
}
