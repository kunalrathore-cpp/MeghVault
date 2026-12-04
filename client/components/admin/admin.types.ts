export type AdminUserRole = "admin" | "user";
export type AdminUserStatus = "active" | "inactive";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: AdminUserRole;
  status: AdminUserStatus;
  isCurrentUser: boolean;
  canDelete: boolean;
  createdAt?: string | null;
};

export type AdminDashboardData = {
  totalUsers: number;
  activeUsers: number;
  adminCount: number;
  userCount: number;
};

export type AdminUserAction = "edit-role" | "logout";
