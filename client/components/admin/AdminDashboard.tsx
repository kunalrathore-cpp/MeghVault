
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AdminHeader } from "./AdminHeader";
import { AdminImportControls } from "./AdminImportControls";
import { AdminStats } from "./AdminStats";
import { AdminR2StorageCard } from "./AdminR2StorageCard";
import { AdminInsights } from "./AdminInsights";
import { UserManagement } from "./UserManagement";
import { AdminUserDialogs } from "./AdminUserDialogs";
import type { AdminDashboardData, AdminUser, AdminUserRole } from "./admin.types";
import { deleteAdminUser, getAdminStats, getAdminUsers, logoutAdminUser, updateAdminUserRole } from "@/lib/api/admin";
import { adminQueryKeys, currentUserQueryKeys } from "@/lib/query-keys";
import { useToastStore } from "@/stores/toast.store";
import styles from "./AdminDashboard.module.css";

const PAGE_SIZE = 8;

export function AdminDashboard() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [role, setRole] = useState<"all" | AdminUserRole>("all");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);
  const [roleUser, setRoleUser] = useState<AdminUser | null>(null);
  const [deleteUser, setDeleteUser] = useState<AdminUser | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const requestParams = useMemo(() => ({
    page,
    limit: PAGE_SIZE,
    role: role === "all" ? "all" as const : role === "admin" ? "Admin" as const : "User" as const,
    status,
    search: debouncedSearch,
  }), [page, role, status, debouncedSearch]);

  const statsQuery = useQuery({
    queryKey: adminQueryKeys.stats,
    queryFn: ({ signal }) => getAdminStats(signal),
    staleTime: 30_000,
  });
  const usersQuery = useQuery({
    queryKey: adminQueryKeys.userPage(requestParams),
    queryFn: ({ signal }) => getAdminUsers(requestParams, signal),
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });

  const refreshAdminDashboard = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: adminQueryKeys.stats }),
    queryClient.invalidateQueries({ queryKey: adminQueryKeys.users }),
  ]);
  const roleMutation = useMutation({
    mutationFn: ({ userId, nextRole }: { userId: string; nextRole: AdminUserRole }) =>
      updateAdminUserRole(userId, nextRole === "admin" ? "Admin" : "User"),
    onSuccess: async (_, variables) => {
      const userName = roleUser?.name ?? "User";
      setRoleUser(null);
      await Promise.all([
        refreshAdminDashboard(),
        queryClient.invalidateQueries({ queryKey: adminQueryKeys.user(variables.userId) }),
        queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.profile }),
      ]);
      showSuccess({ title: "Role updated", message: `${userName} is now ${variables.nextRole === "admin" ? "an admin" : "a user"}.` });
    },
    onError: (error) => showError({ title: "Role update failed", message: error instanceof Error ? error.message : "Could not update this role." }),
  });
  const logoutMutation = useMutation({
    mutationFn: (user: AdminUser) => logoutAdminUser(user.id),
    onSuccess: async (_, user) => {
      await Promise.all([
        refreshAdminDashboard(),
        queryClient.invalidateQueries({ queryKey: adminQueryKeys.user(user.id) }),
        user.isCurrentUser ? queryClient.invalidateQueries({ queryKey: currentUserQueryKeys.profile }) : Promise.resolve(),
      ]);
      showSuccess({ title: "Session ended", message: `${user.name}'s active session was terminated.` });
    },
    onError: (error) => showError({ title: "Logout failed", message: error instanceof Error ? error.message : "Could not end this session." }),
  });
  const deleteMutation = useMutation({
    mutationFn: (user: AdminUser) => deleteAdminUser(user.id),
    onSuccess: async (_, user) => {
      setDeleteUser(null);
      await refreshAdminDashboard();
      queryClient.removeQueries({ queryKey: adminQueryKeys.user(user.id) });
      queryClient.removeQueries({ queryKey: adminQueryKeys.storage.forUser(user.id) });
      showSuccess({ title: "User deleted", message: `${user.name}'s account and stored files were removed.` });
    },
    onError: (error) => showError({ title: "Deletion failed", message: error instanceof Error ? error.message : "Could not delete this account." }),
  });

  const stats: AdminDashboardData | null = statsQuery.data ? {
    totalUsers: statsQuery.data.totalUsers,
    activeUsers: statsQuery.data.activeUsers,
    adminCount: statsQuery.data.adminsCount,
    userCount: Math.max(0, statsQuery.data.totalUsers - statsQuery.data.adminsCount),
  } : null;
  const users: AdminUser[] = (usersQuery.data?.users ?? []).map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatar,
    role: user.role === "Admin" ? "admin" : "user",
    status: user.status === "Active" ? "active" : "inactive",
    isCurrentUser: user.isCurrentUser,
    canDelete: user.canDelete,
    createdAt: user.createdAt,
  }));

  if (statsQuery.isError) {
    return <div className={styles.page}>
      <AdminHeader rbacEnabled={false} />
      <div className={`${styles.pageState} ${styles.pageError}`} role="alert">
        <div><strong>Admin data could not be loaded.</strong><p>{statsQuery.error instanceof Error ? statsQuery.error.message : "Check your session and try again."}</p>
          <button className={styles.filterButton} type="button" onClick={() => { void statsQuery.refetch(); void usersQuery.refetch(); }}>Retry</button>
        </div>
      </div>
    </div>;
  }

  return (
    <div className={styles.page}>
      <AdminHeader rbacEnabled={statsQuery.isSuccess ? true : null} />
      {stats ? <>
        <AdminStats data={stats} />
        <AdminR2StorageCard />
        <AdminInsights data={stats} />
      </> : <div className={styles.pageState} role="status">Loading workspace access metrics…</div>}
      <AdminImportControls />
      <UserManagement
        users={users}
        totalCount={usersQuery.data?.totalCount ?? 0}
        page={page}
        pageSize={PAGE_SIZE}
        role={role}
        status={status}
        search={search}
        isLoading={usersQuery.isLoading}
        isRefreshing={usersQuery.isFetching || statsQuery.isFetching}
        error={usersQuery.isError ? (usersQuery.error instanceof Error ? usersQuery.error.message : "Could not load users.") : null}
        onSearchChange={(value) => { setSearch(value); setPage(1); }}
        onRoleChange={(value) => { setRole(value); setPage(1); }}
        onStatusChange={(value) => { setStatus(value); setPage(1); }}
        onPageChange={setPage}
        onRefresh={() => { void refreshAdminDashboard(); }}
        onUserAction={(action, user) => {
          if (action === "edit-role") setRoleUser(user);
          else logoutMutation.mutate(user);
        }}
        onViewFiles={(user) => navigate(`/admin/users/${encodeURIComponent(user.id)}`)}
        onDeleteUser={setDeleteUser}
      />
      <AdminUserDialogs
        roleUser={roleUser}
        deleteUser={deleteUser}
        isUpdatingRole={roleMutation.isPending}
        isDeleting={deleteMutation.isPending}
        onCloseRole={() => { if (!roleMutation.isPending) setRoleUser(null); }}
        onCloseDelete={() => { if (!deleteMutation.isPending) setDeleteUser(null); }}
        onSaveRole={(userId, nextRole) => roleMutation.mutate({ userId, nextRole })}
        onConfirmDelete={(user) => deleteMutation.mutate(user)}
      />
    </div>
  );
}
