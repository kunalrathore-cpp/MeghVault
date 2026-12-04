
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { FolderCards } from "@/components/files/FolderCards";
import type { VaultFolder } from "@/components/files/files.types";
import type { ItemAction } from "@/components/files/CardActions";
import styles from "./QuickAccess.module.css";

type QuickAccessProps = {
  folders: readonly VaultFolder[];
  emptyMessage: string;
  onFolderAction: (action: ItemAction, folder: VaultFolder) => void;
  starredIds: ReadonlySet<string>;
  onRetry?: () => void;
};

export function QuickAccess({ folders, emptyMessage, onFolderAction, starredIds, onRetry }: QuickAccessProps) {
  const navigate = useNavigate();
  const cards: VaultFolder[] = [...folders]
    .sort((a, b) => Date.parse(b.modifiedAt || "") - Date.parse(a.modifiedAt || ""))
    .slice(0, 4);

  return (
    <section className={styles.section} aria-labelledby="quick-access-title">
      <div className={styles.sectionHeader}>
        <h2 id="quick-access-title">Quick Access</h2>
        <Link className={styles.viewAllLink} to="/directory">View all <ArrowRight aria-hidden="true" /></Link>
      </div>
      {cards.length > 0
        ? <FolderCards folders={cards} ariaLabel="Quick access folders" starredIds={starredIds} onOpen={(folder) => navigate("/directory/" + encodeURIComponent(folder.id))} onAction={onFolderAction} />
        : <div className={styles.emptyState}>
            <p>{emptyMessage}</p>
            {onRetry ? <button type="button" onClick={onRetry}>Try again</button> : null}
          </div>}
    </section>
  );
}


