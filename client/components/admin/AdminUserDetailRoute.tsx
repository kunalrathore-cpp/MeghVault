
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { AdminApiError, getAdminUser, getAdminUserStorage } from "@/lib/api/admin";
import { adminQueryKeys } from "@/lib/query-keys";
import { folderColorKeys, stableFolderColor, type FolderColor } from "@/lib/folders/folder-color";
import type { DirectoryItem } from "@/components/files/files.types";
import { AdminUserDetail } from "./AdminUserDetail";
import type { AdminUser } from "./admin.types";
import styles from "./AdminDashboard.module.css";

const directoryChangedEvent = "meghvault:admin-user-storage-directory-changed";
const fallbackDirectoryIds = new Map<string, string>();

function directoryPreferenceKey(userId: string) {
  return `meghvault:admin-user-storage-directory:${encodeURIComponent(userId)}:v1`;
}

function persistDirectory(userId: string, directoryId: string) {
  fallbackDirectoryIds.set(userId, directoryId);
  try {
    window.localStorage.setItem(directoryPreferenceKey(userId), directoryId);
  } catch {
    // Navigation still works for this session if browser storage is unavailable.
  }
  window.dispatchEvent(new Event(directoryChangedEvent));
}

export function AdminUserDetailRoute({ userId }: { userId: string }) {
  const storageKey = directoryPreferenceKey(userId);
  const subscribeDirectoryId = useCallback((listener: () => void) => {
    const onStorage = (event: StorageEvent) => { if (event.key === storageKey) listener(); };
    window.addEventListener("storage", onStorage);
    window.addEventListener(directoryChangedEvent, listener);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(directoryChangedEvent, listener);
    };
  }, [storageKey]);
  const readDirectoryId = useCallback(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved === "root" || (saved && /^[a-f\d]{24}$/i.test(saved))) return saved;
    }
    catch { /* Fall through to this session's in-memory navigation state. */ }
    return fallbackDirectoryIds.get(userId) ?? "root";
  }, [storageKey, userId]);
  const directoryId = useSyncExternalStore(subscribeDirectoryId, readDirectoryId, () => "root");
  const userQuery = useQuery({
    queryKey: adminQueryKeys.user(userId),
    queryFn: ({ signal }) => getAdminUser(userId, signal),
    staleTime: 30_000,
  });
  const storageQuery = useQuery({
    queryKey: adminQueryKeys.storage.directory(userId, directoryId),
    // Let this read finish when its observer unmounts. The server does not
    // cancel filesystem work on client disconnect, and aborting here can leave
    // an invisible request occupying the admin storage throttle slot.
    queryFn: () => getAdminUserStorage(userId, directoryId),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (failureCount, error) => error instanceof AdminApiError && error.status === 429
      ? failureCount < 2
      : failureCount < 1,
    retryDelay: (attempt, error) => error instanceof AdminApiError && error.status === 429
      ? error.retryAfterMs + 150
      : Math.min(1_000 * 2 ** attempt, 30_000),
  });
  useEffect(() => {
    const resolvedDirectoryId = storageQuery.data?.currentDirectoryId;
    if (resolvedDirectoryId && resolvedDirectoryId !== directoryId) persistDirectory(userId, resolvedDirectoryId);
  }, [directoryId, storageQuery.data?.currentDirectoryId, userId]);

  if (userQuery.isError || storageQuery.isError) {
    const profileFailed = userQuery.isError;
    const failedQuery = profileFailed ? userQuery : storageQuery;
    const error = failedQuery.error;
    return <section className={styles.storageError} role="alert" aria-labelledby="admin-storage-error-title">
      <div className={styles.storageErrorContent}>
        <span className={styles.storageErrorIcon}><AlertCircle aria-hidden="true" /></span>
        <h1 className={styles.storageErrorTitle} id="admin-storage-error-title">
          {profileFailed ? "User details are unavailable" : "User files are temporarily unavailable"}
        </h1>
        <p className={styles.storageErrorMessage}>
          {error instanceof Error ? error.message : "Please try again in a moment."}
        </p>
        <button className={styles.storageRetryButton} type="button" disabled={failedQuery.isFetching} onClick={() => { void failedQuery.refetch(); }}>
          {failedQuery.isFetching ? "Retrying…" : "Try again"}
        </button>
      </div>
    </section>;
  }
  if (!userQuery.data || !storageQuery.data) {
    return <div className={styles.pageState} role="status">Loading user storage…</div>;
  }

  const profile = userQuery.data;
  const user: AdminUser = {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    avatarUrl: profile.avatar,
    role: profile.role === "Admin" ? "admin" : "user",
    status: profile.status === "Active" ? "active" : "inactive",
    isCurrentUser: profile.isCurrentUser,
    canDelete: profile.canDelete,
    createdAt: profile.createdAt,
  };
  const currentParentId = storageQuery.data.currentDirectoryId === "root" ? null : storageQuery.data.currentDirectoryId;
  const items: DirectoryItem[] = [
    ...storageQuery.data.directories.map((directory) => {
      const requestedColor = directory.color as FolderColor | undefined;
      return {
        id: directory.id,
        kind: "folder" as const,
        parentId: currentParentId,
        name: directory.name,
        color: requestedColor && folderColorKeys.includes(requestedColor) ? requestedColor : stableFolderColor(directory.id),
        sizeBytes: directory.size ?? undefined,
        itemCount: directory.itemCount ?? undefined,
        source: "meghvault" as const,
        modifiedAt: directory.updatedAt || directory.createdAt || "",
      };
    }),
    ...storageQuery.data.files.map((file) => ({
      id: file.id,
      kind: "file" as const,
      parentId: currentParentId,
      name: file.name,
      sizeBytes: file.size ?? undefined,
      source: "meghvault" as const,
      modifiedAt: file.updatedAt || file.createdAt || "",
    })),
  ];

  return <AdminUserDetail
    user={user}
    items={items}
    currentDirectoryName={storageQuery.data.currentDirectoryName}
    currentDirectoryId={storageQuery.data.currentDirectoryId}
    breadcrumbs={storageQuery.data.breadcrumbs}
    onOpenDirectory={(nextDirectoryId) => persistDirectory(userId, nextDirectoryId)}
  />;
}
