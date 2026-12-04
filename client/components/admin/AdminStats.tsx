import { Activity, ShieldCheck, UsersRound } from "lucide-react";
import type { AdminDashboardData } from "./admin.types";
import styles from "./AdminDashboard.module.css";

export function AdminStats({ data }: { data: AdminDashboardData }) {
  const stats = [
    { label: "Total Users", value: data.totalUsers, description: "Registered accounts", Icon: UsersRound, tone: "blue" },
    { label: "Active Users", value: data.activeUsers, description: "Users with an active session", Icon: Activity, tone: "purple" },
    { label: "Admins / Users", value: `${data.adminCount} / ${data.userCount}`, description: "Role distribution", Icon: ShieldCheck, tone: "cyan" },
  ] as const;

  return (
    <section className={styles.statsGrid} aria-label="Workspace overview">
      {stats.map(({ label, value, description, Icon, tone }) => (
        <article className={styles.statCard} data-radius-surface="card" data-stat-tone={tone} key={label}>
          <span className={`${styles.statIcon} ${styles[tone]}`} aria-hidden="true"><Icon /></span>
          <div className={styles.statCopy}>
            <h2>{label}</h2>
            <p className={styles.statValue}><strong>{typeof value === "number" ? value.toLocaleString("en-US") : value}</strong></p>
            <p className={styles.trend}>{description}</p>
          </div>
          <span className={styles.miniBars} aria-hidden="true"><i /><i /><i /><i /></span>
        </article>
      ))}
    </section>
  );
}
