
import { Activity, ShieldCheck, UsersRound } from "lucide-react";
import type { CSSProperties } from "react";
import type { AdminDashboardData } from "./admin.types";
import { percentage } from "./admin.utils";
import styles from "./AdminDashboard.module.css";

export function AdminInsights({ data }: { data: AdminDashboardData }) {
  const total = data.adminCount + data.userCount;
  const adminPercent = percentage(data.adminCount, total);
  const activePercent = percentage(data.activeUsers, data.totalUsers);

  return (
    <aside className={styles.insights} aria-label="Workspace access overview">
      <section className={styles.insightCard} data-radius-surface="card" aria-labelledby="role-distribution-title">
        <h2 className={styles.insightTitle} id="role-distribution-title">
          <span><UsersRound aria-hidden="true" /></span>Role Distribution
        </h2>
        <div className={styles.roleContent}>
          <div className={styles.donut} style={{ "--admin-share": `${adminPercent}%` } as CSSProperties} role="img" aria-label={`${data.adminCount} admins and ${data.userCount} users`}>
            <div><strong>{total.toLocaleString("en-US")}</strong><span>Users</span></div>
          </div>
          <dl className={styles.legend}>
            <div><dt><i className={styles.adminDot} />Admin</dt><dd><strong>{data.adminCount}</strong><span>{Math.round(adminPercent)}%</span></dd></div>
            <div><dt><i className={styles.userDot} />User</dt><dd><strong>{data.userCount}</strong><span>{Math.round(percentage(data.userCount, total))}%</span></dd></div>
          </dl>
        </div>
      </section>
      <section className={styles.insightCard} data-radius-surface="card" aria-labelledby="session-status-title">
        <h2 className={styles.insightTitle} id="session-status-title">
          <span><ShieldCheck aria-hidden="true" /></span>Session Access
        </h2>
        <div className={styles.sessionSummary}>
          <div><strong>{data.activeUsers.toLocaleString("en-US")}</strong><span>active users</span></div>
          <div><strong>{Math.max(0, data.totalUsers - data.activeUsers).toLocaleString("en-US")}</strong><span>signed out</span></div>
        </div>
        <div className={styles.sessionTrack} role="meter" aria-label="Share of users with active sessions" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(activePercent)}>
          <span style={{ width: `${activePercent}%` }} />
        </div>
        <p className={styles.sessionFootnote}><Activity aria-hidden="true" /> Session state is based on active server sessions.</p>
      </section>
    </aside>
  );
}
