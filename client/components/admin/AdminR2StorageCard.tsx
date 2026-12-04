
import { useQuery } from "@tanstack/react-query";
import { Database, RefreshCw } from "lucide-react";
import { getAdminR2Storage } from "@/lib/api/admin";
import { adminQueryKeys } from "@/lib/query-keys";
import { formatFileSize } from "@/components/files/file-format";
import styles from "./AdminR2StorageCard.module.css";

export function AdminR2StorageCard() {
  const query = useQuery({ queryKey: adminQueryKeys.r2Storage, queryFn: ({ signal }) => getAdminR2Storage(signal), staleTime: 60_000, refetchInterval: 5 * 60_000, refetchOnWindowFocus: true, retry: false });
  const metrics = query.data;
  const stale = metrics?.stale || (query.isError && Boolean(metrics));
  const reported = metrics ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(metrics.reportedAt)) + " IST" : "";
  return <article className={styles.card} data-radius-surface="card" aria-labelledby="admin-r2-storage-title">
    <span className={styles.icon} aria-hidden="true"><Database /></span>
    <div className={styles.copy}>
      <h2 id="admin-r2-storage-title">Total storage used</h2>
      <p className={styles.value}>{metrics ? formatFileSize(metrics.totalInBytes) : "—"}</p>
      {metrics ? <>
        <p className={styles.note}>Cloudflare R2 · {metrics.objectCount.toLocaleString("en-IN")} objects</p>
        <p className={styles.note}>{stale ? "Last known · " : "Reported · "}<time dateTime={metrics.reportedAt}>{reported}</time></p>
        {stale ? <p className={styles.warning} role="status">Refresh delayed; showing saved data.</p> : null}
        <details className={styles.details}><summary>Storage details</summary><p>Files: {formatFileSize(metrics.payloadInBytes)} · Metadata: {formatFileSize(metrics.metadataInBytes)}</p><p>Pending multipart uploads: {metrics.pendingUploads.toLocaleString("en-IN")}</p><p>Cloudflare analytics may lag behind uploads and deletions.</p></details>
      </> : <p className={styles.note} role={query.isError ? "alert" : "status"}>{query.isPending ? "Loading Cloudflare usage…" : "Cloudflare usage unavailable."}</p>}
    </div>
    <button className={styles.refresh} type="button" aria-label="Refresh Cloudflare storage usage" title="Refresh storage usage; Cloudflare results are cached for up to 5 minutes" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw aria-hidden="true" /></button>
  </article>;
}
