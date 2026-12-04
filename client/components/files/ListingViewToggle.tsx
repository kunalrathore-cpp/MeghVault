
import { LayoutGrid, List } from "lucide-react";
import type { ListingView } from "./files.types";
import styles from "./MyFiles.module.css";

export function ListingViewToggle({
  viewMode,
  onChange,
  ariaLabel = "Listing style",
}: {
  viewMode: ListingView;
  onChange: (view: ListingView) => void;
  ariaLabel?: string;
}) {
  return <div className={styles.viewToggle} data-radius-surface="nested-card" aria-label={ariaLabel} role="group">
    <button className={viewMode === "grid" ? styles.viewActive : ""} type="button" aria-label="Grid view" title="Grid view" aria-pressed={viewMode === "grid"} onClick={() => onChange("grid")}>
      <LayoutGrid aria-hidden="true" />
    </button>
    <button className={viewMode === "list" ? styles.viewActive : ""} type="button" aria-label="List view" title="List view" aria-pressed={viewMode === "list"} onClick={() => onChange("list")}>
      <List aria-hidden="true" />
    </button>
  </div>;
}
