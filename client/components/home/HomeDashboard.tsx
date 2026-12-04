import { invalidateFileState, type FileChange } from "@/lib/files/invalidate-file-state";


import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import type { DirectoryItem, FileAction, VaultFile } from "@/components/files/files.types";
import { FilesDialogs } from "@/components/files/FilesDialogs";
import type { ItemAction } from "@/components/files/CardActions";
import { dispatchHomeItemAction } from "./home-menu-actions";
import { getStarredIds, createFolder, downloadItem, moveItems, moveToTrash, renameItem, toggleStar, updateFolderColor } from "@/lib/api/files";
import { fileQueryKeys, homeQueryKeys, recentQueryKeys } from "@/lib/query-keys";
import { useFilesUi } from "@/stores/files-ui.store";
import { useToastStore } from "@/stores/toast.store";
import { useCurrentUserProfile } from "@/lib/hooks/use-current-user-profile";
import { useHomeDashboard } from "@/lib/hooks/use-home-dashboard";
import { HomeHeroBanner } from "@/components/home/HomeHeroBanner";
import { HomeStatsGrid } from "@/components/home/HomeStatsGrid";
import { QuickAccess } from "@/components/home/QuickAccess";
import { RecentFiles } from "@/components/home/RecentFiles";
import { createHomeDashboardStats } from "@/components/home/home-stats.data";
import type { FolderColor } from "@/lib/folders/folder-color";
import styles from "./HomeDashboard.module.css";

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerSnapshot = () => false;

export function HomeDashboard() {
  const navigateRoute = useNavigate();
  const queryClient = useQueryClient();
  const profile = useCurrentUserProfile();
  const isHydrated = useSyncExternalStore(subscribeToHydration, getHydratedSnapshot, getServerSnapshot);
  const profileData = isHydrated ? profile.data : undefined;
  const dashboard = useHomeDashboard();
  const starred = useQuery({
    queryKey: fileQueryKeys.starredIds,
    queryFn: ({ signal }) => getStarredIds(signal),
    staleTime: 30_000,
  });
  const mutation = useMutation({
    mutationFn: ({ operation }: { operation: () => Promise<unknown>; change: FileChange }) => operation(),
    onSettled: async (_data, _error, request) => {
      await invalidateFileState(queryClient, [], request.change);
    },
  });
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const openDialog = useFilesUi((state) => state.openDialog);
  const closeDialog = useFilesUi((state) => state.closeDialog);
  const dialog = useFilesUi((state) => state.dialog);
  const activeItem = useFilesUi((state) => state.activeItem);
  const [actionError, setActionError] = useState<string | null>(null);
  const previewWasOpen = useRef(false);
  const starredIds = useMemo(() => new Set(starred.data ?? []), [starred.data]);
  const recentFiles = dashboard.data?.recentFiles ?? [];
  const folders = dashboard.data?.folders ?? [];

  useEffect(() => {
    if (dialog === "preview") {
      previewWasOpen.current = true;
      return;
    }
    if (previewWasOpen.current) {
      previewWasOpen.current = false;
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: homeQueryKeys.summary }),
        queryClient.invalidateQueries({ queryKey: recentQueryKeys.all }),
      ]);
    }
  }, [dialog, queryClient]);

  const stats = createHomeDashboardStats({
    fileCount: dashboard.data?.stats.rootFileCount ?? null,
    sharedFileCount: dashboard.data?.stats.sharedFileCount ?? null,
    recentActivityCount: dashboard.data?.stats.recentActivityCount ?? null,
    loading: dashboard.isPending,
    storage: profileData?.storage,
  });

  async function runFileOperation(
    operation: () => Promise<unknown>,
    feedback: { title: string; message: string },
    afterSuccess?: () => void,
    change: FileChange = "content",
  ) {
    setActionError(null);
    try {
      await mutation.mutateAsync({ operation, change });
      showSuccess(feedback);
      afterSuccess?.();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "This action failed. Please try again.";
      setActionError(message);
      showError({ title: "Action failed", message });
    }
  }

  function handleFileAction(action: FileAction, file: VaultFile) {
    setActionError(null);
    dispatchHomeItemAction(action, file, {
      openDialog,
      navigate,
      download: (item) => void runFileOperation(
        () => downloadItem(item),
        { title: "Download ready", message: "“" + item.name + "” is ready." },
        undefined, "activity",
      ),
      toggleStar: (item) => void runFileOperation(
        () => toggleStar(item),
        { title: starredIds.has(item.id) ? "Removed from Starred" : "Added to Starred", message: "“" + item.name + "” was updated." },
        undefined, "star",
      ),
    });
  }

  function handleDialogAction(action: ItemAction, item: DirectoryItem) {
    setActionError(null);
    dispatchHomeItemAction(action, item, {
      openDialog,
      navigate,
      download: (resource) => void runFileOperation(
        () => downloadItem(resource),
        { title: "Download ready", message: "“" + resource.name + "” is ready." },
        undefined, "activity",
      ),
      toggleStar: (resource) => void runFileOperation(
        () => toggleStar(resource),
        { title: "Starred items updated", message: "“" + resource.name + "” was updated." },
        undefined, "star",
      ),
    });
  }

  function navigate(directoryId: string | null) {
    closeDialog();
    navigateRoute(directoryId ? "/directory/" + encodeURIComponent(directoryId) : "/directory");
  }

  function retryDashboard() {
    void dashboard.refetch();
  }

  const loadingMessage = dashboard.isPending;
  const failedMessage = dashboard.isError && !dashboard.data;
  const folderEmptyMessage = loadingMessage
    ? "Loading your recently modified folders…"
    : failedMessage
      ? "Could not load your folders."
      : "No folders in your root directory yet.";
  const recentEmptyMessage = loadingMessage
    ? "Loading your recent file activity…"
    : failedMessage
      ? "Could not load recent file activity."
      : "No file activity in the last 24 hours.";

  return (
    <>
      {actionError && !dialog ? <p className={styles.actionError} role="alert">{actionError}</p> : null}
      <HomeHeroBanner userName={profileData?.name} />
      <HomeStatsGrid stats={stats} />
      <QuickAccess
        folders={folders}
        emptyMessage={folderEmptyMessage}
        onFolderAction={(action, folder) => handleDialogAction(action, folder)}
        starredIds={starredIds}
        onRetry={failedMessage ? retryDashboard : undefined}
      />
      <RecentFiles
        files={recentFiles}
        emptyMessage={recentEmptyMessage}
        starredIds={starredIds}
        onFileAction={handleFileAction}
        onFileOpen={(file) => openDialog("preview", file)}
        onRetry={failedMessage ? retryDashboard : undefined}
      />
      {dialog ? <FilesDialogs
        key={dialog + (activeItem?.id ?? "")}
        parentId={activeItem?.parentId ?? null}
        selected={[]}
        starredIds={starredIds}
        busy={mutation.isPending}
        error={actionError}
        onCreate={(name) => void runFileOperation(
          () => createFolder(name, activeItem?.parentId ?? null),
          { title: "Folder created", message: "“" + name + "” is ready." },
          closeDialog,
        )}
        onRename={(item, name) => void runFileOperation(
          () => renameItem(item, name),
          { title: "Rename complete", message: "“" + item.name + "” is now “" + name + "”." },
          closeDialog,
          "metadata",
        )}
        onMove={(items, targetId) => void runFileOperation(
          () => moveItems(items, targetId),
          { title: "Move complete", message: items.length + (items.length === 1 ? " item was moved." : " items were moved.") },
          closeDialog,
        )}
        onTrash={(items) => void runFileOperation(async () => {
          for (const item of items) await moveToTrash(item);
        }, { title: "Moved to Trash", message: items.length + (items.length === 1 ? " item was moved to Trash." : " items were moved to Trash.") }, closeDialog)}
        onUpdateFolderColor={(folder, color: FolderColor) => void runFileOperation(
          () => updateFolderColor(folder.id, color),
          { title: "Folder color updated", message: "“" + folder.name + "” was updated." },
          closeDialog,
          "metadata",
        )}
        onNavigate={navigate}
        onItemAction={handleDialogAction}
      /> : null}
    </>
  );
}
