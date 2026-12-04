
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ChevronLeft, ChevronRight, Eye, Filter, LogOut, Pencil,
  RefreshCw, Search, Trash2, UsersRound, X,
} from "lucide-react";
import { CollaboratorAvatar } from "@/components/recent/CollaboratorAvatar";
import { ThemeSelect } from "@/components/ui/ThemeSelect";
import type { AdminUser, AdminUserAction, AdminUserRole } from "./admin.types";
import styles from "./AdminDashboard.module.css";

type UserManagementProps = {
  users: readonly AdminUser[];
  totalCount: number;
  page: number;
  pageSize: number;
  role: "all" | AdminUserRole;
  status: "all" | "active" | "inactive";
  search: string;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  onSearchChange: (value: string) => void;
  onRoleChange: (value: "all" | AdminUserRole) => void;
  onStatusChange: (value: "all" | "active" | "inactive") => void;
  onPageChange: (page: number) => void;
  onRefresh: () => void;
  onUserAction: (action: AdminUserAction, user: AdminUser) => void;
  onViewFiles: (user: AdminUser) => void;
  onDeleteUser: (user: AdminUser) => void;
};

const roleOptions = [
  { value: "all", label: "All roles" },
  { value: "admin", label: "Admin" },
  { value: "user", label: "User" },
] as const;
const statusOptions = [
  { value: "all", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "inactive", label: "Logged out" },
] as const;

function joinedLabel(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" }).format(new Date(value));
}

export function UserManagement({
  users, totalCount, page, pageSize, role, status, search, isLoading,
  isRefreshing, error, onSearchChange, onRoleChange, onStatusChange,
  onPageChange, onRefresh, onUserAction, onViewFiles, onDeleteUser,
}: UserManagementProps) {
  const [showFilters, setShowFilters] = useState(false);
  const filtersActive = role !== "all" || status !== "all";
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));
  const firstItem = totalCount ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, totalCount);

  return (
    <section className={styles.usersCard} id="user-management" data-radius-surface="card" data-glass-hover="none" aria-labelledby="user-management-title">
      <div className={styles.usersHeader}>
        <div>
          <h2 id="user-management-title">User Management</h2>
          <p>{totalCount.toLocaleString("en-US")} matching users <span aria-hidden="true">•</span> Manage roles, sessions and access</p>
        </div>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search aria-hidden="true" />
            <span className={styles.srOnly}>Search users by name or email</span>
            <input type="search" placeholder="Search users..." value={search} onChange={(event) => onSearchChange(event.target.value)} />
            {search ? <button className={styles.clearSearch} type="button" aria-label="Clear search" onClick={() => onSearchChange("")}><X aria-hidden="true" /></button> : null}
          </label>
          <button className={`${styles.filterButton} ${filtersActive ? styles.filterActive : ""}`} type="button" aria-expanded={showFilters} aria-controls="admin-user-filters" onClick={() => setShowFilters((open) => !open)}>
            <Filter aria-hidden="true" />Filter{filtersActive ? " •" : ""}
          </button>
          <button className={styles.toolbarRefresh} type="button" onClick={onRefresh} disabled={isRefreshing} aria-label="Refresh Admin data" title="Refresh users and metrics">
            <RefreshCw className={isRefreshing ? styles.refreshSpin : ""} aria-hidden="true" /><span>Refresh</span>
          </button>
        </div>
      </div>

      {showFilters ? <div className={styles.filters} id="admin-user-filters">
        <div className={styles.filterField}><span>Role</span><ThemeSelect label="Role" value={role} onChange={onRoleChange} options={roleOptions} /></div>
        <div className={styles.filterField}><span>Status</span><ThemeSelect label="Status" value={status} onChange={onStatusChange} options={statusOptions} /></div>
        <button className={styles.resetFilters} type="button" onClick={() => { onRoleChange("all"); onStatusChange("all"); }}>Reset filters</button>
      </div> : null}

      <div className={styles.tableScroll} data-radius-surface="card" data-glass-hover="none">
        <table className={styles.userTable}>
          <caption className={styles.srOnly}>Workspace users, roles, session status and account creation date</caption>
          <thead><tr>
            <th scope="col">User</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col" className={styles.actionsHeading}>Actions</th>
          </tr></thead>
          <tbody>
            {users.map((user) => <tr className={styles.userRow} key={user.id}>
              <td><Link className={styles.userIdentity} to={`/admin/users/${encodeURIComponent(user.id)}`} aria-label={`View ${user.name}'s files`}>
                <CollaboratorAvatar className={styles.avatar} person={{ ...user, avatarUrl: user.avatarUrl ?? undefined }} />
                <div><strong>{user.name}</strong><span>{user.email}</span></div>
              </Link></td>
              <td><span className={`${styles.badge} ${user.role === "admin" ? styles.admin : styles.user}`}>{user.role === "admin" ? "Admin" : "User"}</span></td>
              <td><span className={`${styles.badge} ${styles.statusBadge} ${user.status === "active" ? styles.active : styles.inactive}`}><span className={styles.statusDot} aria-hidden="true" />{user.status === "active" ? "Active" : "Logged out"}</span></td>
              <td><time dateTime={joinedLabel(user.createdAt) === "—" ? undefined : user.createdAt ?? undefined} title={joinedLabel(user.createdAt) !== "—" ? `Joined ${joinedLabel(user.createdAt)}` : "Join date unavailable"}>{joinedLabel(user.createdAt)}</time></td>
              <td><div className={styles.rowActions}>
                <button type="button" aria-label={`Edit role for ${user.name}`} title="Manage role" onClick={() => onUserAction("edit-role", user)}><Pencil /></button>
                <button type="button" className={styles.deactivateButton} aria-label={`Log out ${user.name}`} title={user.status === "active" ? "End active session" : "No active session"} disabled={user.status !== "active"} onClick={() => onUserAction("logout", user)}><LogOut /></button>
                <button type="button" className={styles.viewFilesButton} aria-label={`View files for ${user.name}`} title="View user files" onClick={() => onViewFiles(user)}><Eye /></button>
                <button type="button" className={styles.deleteActionButton} aria-label={`Delete account for ${user.name}`} title={!user.canDelete ? (user.isCurrentUser ? "You cannot delete your own account" : "Admin accounts cannot be deleted") : "Delete account"} disabled={!user.canDelete} onClick={() => onDeleteUser(user)}><Trash2 /></button>
              </div></td>
            </tr>)}
            {isLoading ? <tr><td className={styles.emptyState} colSpan={5}>Loading users…</td></tr> : null}
            {error ? <tr><td className={`${styles.emptyState} ${styles.pageError}`} colSpan={5} role="alert">{error}</td></tr> : null}
            {!isLoading && !error && !users.length ? <tr><td className={styles.emptyState} colSpan={5}><UsersRound aria-hidden="true" /><strong>No users found</strong><span>Try another search or filter.</span></td></tr> : null}
          </tbody>
        </table>
      </div>

      {totalCount > pageSize ? <div className={styles.pagination}>
        <span>Showing {firstItem}–{lastItem} of {totalCount.toLocaleString("en-US")} users</span>
        <div className={styles.paginationControls}>
          <button type="button" aria-label="Previous page" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft aria-hidden="true" />Previous</button>
          <span>Page {page} of {pageCount}</span>
          <button type="button" aria-label="Next page" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Next<ChevronRight aria-hidden="true" /></button>
        </div>
      </div> : null}
    </section>
  );
}


