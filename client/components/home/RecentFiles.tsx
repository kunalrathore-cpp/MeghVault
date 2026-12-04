
import { Link } from "react-router-dom";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { FilesTable, type FileSort } from "@/components/files/FilesTable";
import type { FilesActions, VaultFile } from "@/components/files/files.types";
import styles from "./RecentFiles.module.css";

type RecentFilesProps = {
  files: readonly VaultFile[];
  emptyMessage: string;
  starredIds: ReadonlySet<string>;
  onFileAction: NonNullable<FilesActions["onFileAction"]>;
  onFileOpen: (file: VaultFile) => void;
  onRetry?: () => void;
};

function activityTimestamp(file: VaultFile) {
  const timestamp = Date.parse(file.lastActivityAt ?? file.modifiedAt);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

export function RecentFiles({ files, emptyMessage, starredIds, onFileAction, onFileOpen, onRetry }: RecentFilesProps) {
  const [sort, setSort] = useState<FileSort>();
  const recent = [...files].sort((a, b) => activityTimestamp(b) - activityTimestamp(a)).slice(0, 5);
  const visibleFiles = sort ? recent.toSorted((a, b) => {
    const comparison = sort.field === "name"
      ? a.name.localeCompare(b.name)
      : activityTimestamp(a) - activityTimestamp(b);
    return sort.direction === "asc" ? comparison : -comparison;
  }) : recent;

  return (
    <section className={styles.section} aria-labelledby="recent-files-title">
      <div className={styles.sectionHeader}>
        <h2 id="recent-files-title">Recent Files</h2>
        <Link className={styles.viewAllLink} to="/recent">View all <ArrowRight aria-hidden="true" /></Link>
      </div>
      {visibleFiles.length > 0
        ? <FilesTable
            caption="Recent files"
            modifiedLabel="Last activity"
            files={visibleFiles}
            starredIds={starredIds}
            sort={sort}
            onSort={(field) => setSort((current) => ({
              field,
              direction: current?.field === field && current.direction === "asc" ? "desc" : "asc",
            }))}
            onFileAction={onFileAction}
            onFileOpen={onFileOpen}
          />
        : <div className={styles.emptyState}>
            <p>{emptyMessage}</p>
            {onRetry ? <button type="button" onClick={onRetry}>Try again</button> : null}
          </div>}
    </section>
  );
}



