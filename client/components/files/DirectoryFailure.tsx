import { FolderSearch, LockKeyhole, CloudOff, RefreshCw, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { DirectoryLoadError } from "@/lib/api/directory";
import styles from "./DirectoryFailure.module.css";

export function DirectoryFailure({ error, retry, busy = false }: {
  error?: unknown;
  retry?: () => void;
  busy?: boolean;
}) {
  const status = error instanceof DirectoryLoadError ? error.status : error === undefined ? 404 : 0;
  const missing = status === 404;
  const expired = status === 401;
  const denied = status === 403;
  const Icon = missing ? FolderSearch : expired || denied ? LockKeyhole : CloudOff;
  const title = missing ? "We couldn't find this folder" : expired ? "Sign in to view your files" : denied ? "This folder needs permission" : "We couldn't open this folder";
  const description = missing
    ? "It may have been moved to Trash, deleted, or the link may be incorrect. Your other files are still in My Drive."
    : expired ? "Your session has expired. Sign in again to continue to your workspace."
    : denied ? "Your account doesn't have access to this folder. Ask its owner to share it with you."
    : "We couldn't load the folder's contents. Check your connection and try again.";

  return <section className={styles.page} aria-labelledby="directory-error-title">
    <nav className={styles.breadcrumb} aria-label="Breadcrumb"><Link to="/directory">My Drive</Link><span aria-hidden="true">/</span><span>Folder unavailable</span></nav>
    <div className={styles.content}>
      <div className={styles.icon} aria-hidden="true"><Icon size={42} strokeWidth={1.5} /></div>
      <p className={styles.label}>MY DRIVE</p>
      <h1 id="directory-error-title">{title}</h1>
      <p className={styles.description}>{description}</p>
      <div className={styles.actions}>
        <Link className={styles.primary} to={expired ? "/auth" : "/directory"}><ArrowLeft size={17} aria-hidden="true" />{expired ? "Go to sign in" : "Back to My Drive"}</Link>
        {!missing && !expired && !denied && retry ? <button type="button" disabled={busy} onClick={retry}><RefreshCw size={17} aria-hidden="true" />{busy ? "Trying again…" : "Try again"}</button> : null}
        {missing ? <Link to="/trash">Check Trash</Link> : null}
      </div>
      <p className={styles.status} role="status">{busy ? "Checking the connection…" : ""}</p>
    </div>
  </section>;
}
