
import { useSyncExternalStore, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import styles from "./AdminDashboard.module.css";

const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function AdminAccessGate({ children }: { children: ReactNode }) {
  const profileQuery = useCurrentUserProfile();
  const isHydrated = useSyncExternalStore(subscribeToHydration, getClientSnapshot, getServerSnapshot);

  // A warm browser query cache must not change the initial server/hydration markup.
  // Once verified, keep the dashboard mounted during background profile refreshes.
  if (!isHydrated || profileQuery.isPending) {
    return <div className={styles.page}><section className={styles.pageState} role="status">Verifying administrator access…</section></div>;
  }

  if (profileQuery.isError) {
    return <div className={styles.page}>
      <section className={styles.pageState + " " + styles.pageError} role="alert">
        <div>
          <strong>Administrator access could not be verified.</strong>
          <p>{profileQuery.error instanceof Error ? profileQuery.error.message : "Check your session and try again."}</p>
          <button className={styles.filterButton} type="button" onClick={() => void profileQuery.refetch()}>Try again</button>
        </div>
      </section>
    </div>;
  }

  if (profileQuery.data.role !== "Admin") {
    return <div className={styles.page}>
      <section className={styles.pageState} role="status">
        <div>
          <strong>Administrator access required</strong>
          <p>This page is available only to administrator accounts.</p>
          <Link className={styles.filterButton} to="/">Return to workspace</Link>
        </div>
      </section>
    </div>;
  }

  return children;
}
