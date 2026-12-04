
import { useQuery } from "@tanstack/react-query";
import { CloudDownload } from "lucide-react";
import { getImportAvailability, importSettingsQueryKeys } from "@/lib/api/import-settings";
import { formatStoragePercentage } from "@/lib/storage";
import { formatFileSize } from "@/components/files/file-format";
import styles from "./ImportAllowanceMeter.module.css";

export function ImportAllowanceMeter({ userId }: { userId?: string }) {
  const query = useQuery({ queryKey: importSettingsQueryKeys.availability, queryFn: ({ signal }) => getImportAvailability(signal), enabled: Boolean(userId), staleTime: 15_000, refetchOnMount: "always", refetchOnWindowFocus: true, refetchInterval: 60_000, retry: false });
  const allowance = query.data?.bandwidth;
  const maximum = BigInt(allowance?.maximumInBytes ?? "0");
  const used = BigInt(allowance?.usedInBytes ?? "0");
  const percent = allowance ? maximum === BigInt(0) ? 100 : Math.min(100, Number(used * BigInt(10000) / maximum) / 100) : 0;
  const level = percent >= 90 ? "danger" : percent >= 75 ? "warning" : "normal";
  return <section className={styles.meter} data-radius-surface="card" aria-labelledby="account-import-allowance-title">
    <header className={styles.header}><div><CloudDownload aria-hidden="true" /><h3 id="account-import-allowance-title">Import allowance</h3></div>{allowance && !query.isError ? <strong data-level={level}>{formatStoragePercentage(percent)} used</strong> : null}</header>
    {query.isPending ? <p className={styles.note} role="status">Loading import allowance…</p> : query.isError ? <div className={styles.error} role="alert"><span>Import allowance could not be loaded.</span><button type="button" onClick={() => void query.refetch()}>Try again</button></div> : allowance ? <>
      <div className={styles.track} role="progressbar" aria-label="Import allowance used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${formatFileSize(allowance.usedInBytes)} used of ${formatFileSize(allowance.maximumInBytes)}`}><span data-level={level} style={{ width: `${percent}%` }} /></div>
      <div className={styles.metrics} role="group" aria-label="Import allowance amounts"><div><strong>{formatFileSize(allowance.usedInBytes)}</strong><span>Used</span></div><div><strong>{formatFileSize(allowance.availableInBytes)}</strong><span>Remaining</span></div><div><strong>{formatFileSize(allowance.maximumInBytes)}</strong><span>Per cycle</span></div></div>
      <p className={styles.note}>Renews <time dateTime={allowance.resetsAt}>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(allowance.resetsAt))} IST</time> · Every 31 days</p>
      <p className={styles.note}>Shared across Drive, Photos and GitHub. Includes active imports.</p>
    </> : null}
  </section>;
}
