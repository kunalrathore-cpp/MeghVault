import { invalidateFileState, reconcileFileStateAfterInterruption } from "@/lib/files/invalidate-file-state";


import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getCurrentUserProfile } from "@/lib/api/user-profile";
import { getDirectoryListing } from "@/lib/api/directory";
import { validateStorageSize } from "@/lib/storage";
import { currentUserQueryKeys } from "@/lib/query-keys";
import { useQueryClient } from "@tanstack/react-query";
import { snapshotFiles, validateUploadSize } from "@/lib/upload-limit";
import { uploadFile } from "@/lib/api/files";
import { importGoogleDriveItem, type GoogleDriveFile, type GoogleDriveProgress } from "@/lib/api/integrations/google-drive/google-drive";
import { getImportAvailability, importSettingsQueryKeys } from "@/lib/api/import-settings";
import { importGooglePhotosItems, type GooglePhotosItem, type GooglePhotosProgress } from "@/lib/api/integrations/google-photos/google-photos";
import { importGithubRepository, type GithubImportSelection, type GithubProgress } from "@/lib/api/integrations/github/github";
import { useToastStore } from "@/stores/toast.store";

const MAX_CONCURRENT_UPLOADS = 3;

export type UploadStatus = "pending" | "uploading" | "completed" | "error";

type UploadBase = {
  id: string;
  parentId: string | null;
  name: string;
  size: number;
  loadedBytes: number;
  progress: number;
  status: UploadStatus;
  error: string | null;
};

export type UploadItem = UploadBase & (
  | { kind: "upload"; file: File }
  | { kind: "google-drive-import"; driveFile: GoogleDriveFile; statusText?: string; liveDetails?: GoogleDriveProgress }
  | { kind: "google-photos-import"; photosItems: readonly GooglePhotosItem[]; statusText?: string; liveDetails?: GooglePhotosProgress }
  | { kind: "github-import"; repository: GithubImportSelection; statusText?: string; liveDetails?: GithubProgress }
);

type UploadPatch = Partial<UploadBase> & {
  statusText?: string;
  liveDetails?: GoogleDriveProgress | GooglePhotosProgress | GithubProgress;
};

type UploadContextValue = {
  uploads: UploadItem[];
  isTrayOpen: boolean;
  setIsTrayOpen: React.Dispatch<React.SetStateAction<boolean>>;
  enqueueFiles: (files: FileList | File[], parentId: string | null) => void;
  enqueueGoogleDriveImports: (items: readonly GoogleDriveFile[], parentId: string | null) => void;
  enqueueGooglePhotosImports: (items: readonly GooglePhotosItem[], parentId: string | null) => void;
  enqueueGithubImports: (items: readonly GithubImportSelection[], parentId: string | null) => void;
  cancelUpload: (id: string) => void;
  cancelAll: () => void;
  retryUpload: (id: string) => void;
  clearCompleted: () => void;
  dismissTray: () => void;
};

const UploadContext = createContext<UploadContextValue | null>(null);
type UploadActions = Omit<UploadContextValue, "uploads" | "isTrayOpen">;
const UploadActionsContext = createContext<UploadActions | null>(null);
const PendingPhotosImportContext = createContext(false);

export function UploadProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [isTrayOpen, setIsTrayOpen] = useState(true);
  const uploadsRef = useRef<UploadItem[]>([]);
  const queueRef = useRef<UploadItem[]>([]);
  const localReservations = useRef(new Map<string, { ownerId: string; size: number }>());
  const activeCountRef = useRef(0);
  const controllersRef = useRef(new Map<string, AbortController>());
  const cancelledIdsRef = useRef(new Set<string>());
  const pumpQueueRef = useRef<() => void>(() => undefined);

  const commitUploads = useCallback((update: (current: UploadItem[]) => UploadItem[]) => {
    setUploads((current) => {
      const next = update(current);
      uploadsRef.current = next;
      return next;
    });
  }, []);

  const updateUpload = useCallback((id: string, patch: UploadPatch) => {
    commitUploads((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  }, [commitUploads]);

  const processUpload = useCallback(async (queuedItem: UploadItem) => {
    if (cancelledIdsRef.current.has(queuedItem.id)) return;
    const controller = new AbortController();
    let interrupted = false;
    controllersRef.current.set(queuedItem.id, controller);
    updateUpload(queuedItem.id, { status: "uploading", error: null });
    if (queuedItem.kind === "google-drive-import" || queuedItem.kind === "google-photos-import" || queuedItem.kind === "github-import") {
      updateUpload(queuedItem.id, {
        statusText: queuedItem.kind === "google-drive-import"
          ? "Connecting to Google Drive"
          : queuedItem.kind === "google-photos-import"
            ? "Connecting to Google Photos"
            : "Preparing GitHub repository",
        liveDetails: undefined,
      });
    }

    try {
      if (queuedItem.kind !== "upload") {
        const availability = await queryClient.fetchQuery({ queryKey: importSettingsQueryKeys.availability, queryFn: ({ signal }) => getImportAvailability(signal), staleTime: 0 });
        const provider = queuedItem.kind === "google-drive-import" ? "google-drive" : queuedItem.kind === "google-photos-import" ? "google-photos" : "github";
        if (!availability.providers[provider]) throw new Error(availability.message);
        const account = await getCurrentUserProfile(controller.signal);
        const storage = queuedItem.parentId ? (await getDirectoryListing(queuedItem.parentId)).uploadStorage : account.storage;
        const knownSize = queuedItem.kind === "google-drive-import" ? queuedItem.size : 0;
        validateStorageSize({ name: queuedItem.name, size: knownSize }, storage);
      }
      if (queuedItem.kind === "google-drive-import") {
        const result = await importGoogleDriveItem(queuedItem.driveFile, queuedItem.parentId, {
          signal: controller.signal,
          onProgress: (event) => {
            const progress = Math.min(99, Math.max(1, event.percent ?? 1));
            const statusText = event.total && event.total > 1
              ? event.completed + "/" + event.total + " files (" + progress + "%)"
              : progress + "%";
            updateUpload(queuedItem.id, {
              progress,
              statusText,
              liveDetails: event,
            });
          },
        });
        const rootFailure = result.failedItems?.find((failed) => failed.id === queuedItem.driveFile.id);
        if (rootFailure) throw new Error(rootFailure.error || "Google Drive could not import this item.");
        const failedCount = result.failedItems?.length ?? 0;
        updateUpload(queuedItem.id, {
          status: "completed",
          loadedBytes: queuedItem.size,
          progress: 100,
          statusText: failedCount ? "Completed with " + failedCount + " skipped item(s)" : "Complete",
        });
        useToastStore.getState().showSuccess({
          title: failedCount ? "Drive import completed with skips" : "Drive import complete",
          message: failedCount
            ? "Imported “" + queuedItem.name + "”; " + failedCount + " item(s) could not be imported."
            : "Imported “" + queuedItem.name + "” from Google Drive.",
        });
        return;
      }

      if (queuedItem.kind === "google-photos-import") {
        const result = await importGooglePhotosItems(queuedItem.photosItems, queuedItem.parentId, {
          signal: controller.signal,
          onProgress: (event) => {
            const progress = Math.min(99, Math.max(1, event.percent ?? 1));
            const statusText = event.total && event.total > 1
              ? `${event.completed ?? 0}/${event.total} items (${progress}%)`
              : `${progress}%`;
            updateUpload(queuedItem.id, { progress, statusText, liveDetails: event });
          },
        });
        const failedCount = result.failedItems?.length ?? 0;
        if (failedCount >= queuedItem.photosItems.length) {
          throw new Error(result.failedItems?.[0]?.error || "Google Photos could not import the selected items.");
        }
        updateUpload(queuedItem.id, {
          status: "completed",
          progress: 100,
          statusText: failedCount ? `Completed with ${failedCount} skipped item(s)` : "Complete",
        });
        useToastStore.getState().showSuccess({
          title: failedCount ? "Google Photos import completed with skips" : "Google Photos import complete",
          message: failedCount
            ? `Imported ${queuedItem.photosItems.length - failedCount} item(s); ${failedCount} could not be imported.`
            : `Imported ${queuedItem.photosItems.length} photo${queuedItem.photosItems.length === 1 ? "" : "s"} or video${queuedItem.photosItems.length === 1 ? "" : "s"} from Google Photos.`,
        });
        return;
      }

      if (queuedItem.kind === "github-import") {
        const result = await importGithubRepository(queuedItem.repository, queuedItem.parentId, {
          signal: controller.signal,
          onProgress: (event) => {
            const progress = Math.min(99, Math.max(1, event.percent ?? 1));
            updateUpload(queuedItem.id, {
              progress,
              statusText: `${event.completed ?? 0}/${event.total ?? 1} files (${progress}%)`,
              liveDetails: event,
            });
          },
        });
        const failure = result.failedItems?.find((item) => item.id === queuedItem.repository.id);
        if (failure || !result.success) {
          throw new Error(failure?.error || "GitHub could not import this repository.");
        }
        updateUpload(queuedItem.id, {
          status: "completed",
          loadedBytes: queuedItem.size,
          progress: 100,
          statusText: queuedItem.repository.format === "zip" ? "ZIP archive imported" : "Repository imported",
        });
        useToastStore.getState().showSuccess({
          title: "GitHub import complete",
          message: `${queuedItem.repository.fullName} was imported as ${queuedItem.repository.format === "zip" ? "a ZIP archive" : "a project folder"}.`,
        });
        return;
      }

      await uploadFile(queuedItem.file, queuedItem.parentId, {
        signal: controller.signal,
        onProgress: ({ loaded, percent }) => {
          updateUpload(queuedItem.id, {
            loadedBytes: loaded,
            progress: Math.max(1, Math.min(99, percent)),
          });
        },
      });
      updateUpload(queuedItem.id, {
        status: "completed",
        loadedBytes: queuedItem.size,
        progress: 100,
      });
      useToastStore.getState().showSuccess({ title: "Upload complete", message: `“${queuedItem.name}” was uploaded.` });

    } catch (error) {
      interrupted = true;
      if (controller.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
        commitUploads((current) => current.filter((item) => item.id !== queuedItem.id));
      } else {
        const message = error instanceof Error ? error.message : "The operation failed. Please retry.";
        updateUpload(queuedItem.id, {
          status: "error",
          error: message,
        });
        useToastStore.getState().showError({
          title: queuedItem.kind === "google-drive-import"
            ? "Drive import failed"
            : queuedItem.kind === "google-photos-import"
              ? "Google Photos import failed"
              : queuedItem.kind === "github-import"
                ? "GitHub import failed"
                : "Upload failed",
          message: "“" + queuedItem.name + "”: " + message,
        });
      }
    } finally {
      if (queuedItem.kind !== "upload") void queryClient.invalidateQueries({ queryKey: importSettingsQueryKeys.availability });
      localReservations.current.delete(queuedItem.id);
      void invalidateFileState(queryClient);
      if (interrupted || controller.signal.aborted) {
        reconcileFileStateAfterInterruption(queryClient);
      }
      controllersRef.current.delete(queuedItem.id);
      cancelledIdsRef.current.delete(queuedItem.id);
      activeCountRef.current = Math.max(0, activeCountRef.current - 1);
      pumpQueueRef.current();
    }
  }, [commitUploads, queryClient, updateUpload]);

  const pumpQueue = useCallback(() => {
    while (activeCountRef.current < MAX_CONCURRENT_UPLOADS && queueRef.current.length > 0) {
      const item = queueRef.current.shift();
      if (!item || cancelledIdsRef.current.has(item.id)) continue;
      activeCountRef.current += 1;
      void processUpload(item);
    }
  }, [processUpload]);

  useEffect(() => { pumpQueueRef.current = pumpQueue; }, [pumpQueue]);

  const enqueueFiles = useCallback(async (files: FileList | File[], parentId: string | null) => {
    // The picker clears its input immediately after this call. FileList is live,
    // so retain File objects before the first asynchronous profile/storage read.
    const selectedFiles = snapshotFiles(files);
    if (!selectedFiles.length) return;
    let storage;
    let maxUploadSize;
    try {
      const account = await queryClient.fetchQuery({ queryKey: currentUserQueryKeys.profile, queryFn: ({ signal }) => getCurrentUserProfile(signal), staleTime: 0 });
      maxUploadSize = account.maxUploadSize;
      storage = parentId ? (await getDirectoryListing(parentId)).uploadStorage : account.storage;
      validateStorageSize({ name: "Upload", size: 0 }, storage);
    } catch (error) {
      useToastStore.getState().showError({ title: "Cannot upload files", message: (error as Error).message });
      return;
    }
    let localPending = BigInt(0), localActive = BigInt(0);
    for (const [id, allocation] of localReservations.current) {
      if (allocation.ownerId !== storage!.ownerId) continue;
      if (controllersRef.current.has(id)) localActive += BigInt(allocation.size);
      else localPending += BigInt(allocation.size);
    }
    const remoteReserved = BigInt(storage!.reservedInBytes);
    let budget = BigInt(storage!.availableInBytes) - (remoteReserved > localActive ? remoteReserved : localActive) - localPending;
    const accepted = selectedFiles.filter((file) => {
      try {
        validateUploadSize(file, maxUploadSize);
        validateStorageSize(file, { ...storage!, availableForUploadInBytes: (budget > BigInt(0) ? budget : BigInt(0)).toString() });
        budget -= BigInt(file.size);
        return true;
      }
      catch (error) {
        useToastStore.getState().showError({ title: "Cannot upload file", message: (error as Error).message });
        return false;
      }
    });
    const nextUploads = accepted.map<UploadItem>((file) => ({
      id: crypto.randomUUID(),
      kind: "upload",
      file,
      parentId,
      name: file.name,
      size: file.size,
      loadedBytes: 0,
      progress: 0,
      status: "pending",
      error: null,
    }));
    if (!nextUploads.length) return;
    for (const item of nextUploads) localReservations.current.set(item.id, { ownerId: storage!.ownerId, size: item.size });
    commitUploads((current) => [...nextUploads, ...current]);
    queueRef.current.push(...nextUploads);
    setIsTrayOpen(true);
    queueMicrotask(() => pumpQueueRef.current());
  }, [commitUploads, queryClient]);

  const enqueueGoogleDriveImports = useCallback((items: readonly GoogleDriveFile[], parentId: string | null) => {
    const nextImports = items.map<UploadItem>((driveFile) => ({
      id: crypto.randomUUID(),
      kind: "google-drive-import",
      driveFile,
      parentId,
      name: driveFile.name,
      size: driveFile.size && Number.isSafeInteger(Number(driveFile.size)) ? Number(driveFile.size) : 0,
      loadedBytes: 0,
      progress: 0,
      status: "pending",
      error: null,
      statusText: "Waiting to import",
    }));
    if (!nextImports.length) return;
    commitUploads((current) => [...nextImports, ...current]);
    queueRef.current.push(...nextImports);
    setIsTrayOpen(true);
    queueMicrotask(() => pumpQueueRef.current());
  }, [commitUploads]);

  const enqueueGooglePhotosImports = useCallback((items: readonly GooglePhotosItem[], parentId: string | null) => {
    if (!items.length) return;
    const nextImports: UploadItem[] = [{
      id: crypto.randomUUID(),
      kind: "google-photos-import",
      photosItems: items,
      parentId,
      name: `${items.length} Google Photos item${items.length === 1 ? "" : "s"}`,
      size: 0,
      loadedBytes: 0,
      progress: 0,
      status: "pending",
      error: null,
      statusText: "Waiting to import",
    }];
    commitUploads((current) => [...nextImports, ...current]);
    queueRef.current.push(...nextImports);
    setIsTrayOpen(true);
    queueMicrotask(() => pumpQueueRef.current());
  }, [commitUploads]);

  const enqueueGithubImports = useCallback((items: readonly GithubImportSelection[], parentId: string | null) => {
    const nextImports = items.map<UploadItem>((repository) => ({
      id: crypto.randomUUID(),
      kind: "github-import",
      repository,
      parentId,
      name: repository.fullName,
      size: Math.max(0, Math.round((repository.sizeKb ?? 0) * 1024)),
      loadedBytes: 0,
      progress: 0,
      status: "pending",
      error: null,
      statusText: "Waiting to import",
    }));
    if (!nextImports.length) return;
    commitUploads((current) => [...nextImports, ...current]);
    queueRef.current.push(...nextImports);
    setIsTrayOpen(true);
    queueMicrotask(() => pumpQueueRef.current());
  }, [commitUploads]);

  const cancelUpload = useCallback((id: string) => {
    const controller = controllersRef.current.get(id);
    cancelledIdsRef.current.add(id);
    queueRef.current = queueRef.current.filter((item) => item.id !== id);
    if (controller) controller.abort();
    else {
      cancelledIdsRef.current.delete(id);
      localReservations.current.delete(id);
      commitUploads((current) => current.filter((item) => item.id !== id));
    }
  }, [commitUploads]);

  const cancelAll = useCallback(() => {
    queueRef.current.forEach((item) => cancelledIdsRef.current.add(item.id));
    for (const id of localReservations.current.keys()) if (!controllersRef.current.has(id)) localReservations.current.delete(id);
    queueRef.current = [];
    controllersRef.current.forEach((controller, id) => {
      cancelledIdsRef.current.add(id);
      controller.abort();
    });
    commitUploads((current) => current.filter((item) => item.status === "completed" || item.status === "error"));
  }, [commitUploads]);

  const retryUpload = useCallback((id: string) => {
    const item = uploadsRef.current.find((upload) => upload.id === id && upload.status === "error");
    if (!item) return;
    const retry: UploadItem = item.kind === "upload"
      ? { ...item, status: "pending", error: null, progress: 0, loadedBytes: 0 }
      : { ...item, status: "pending", error: null, progress: 0, loadedBytes: 0, statusText: "Waiting to import", liveDetails: undefined };
    updateUpload(id, retry);
    queueRef.current.push(retry);
    setIsTrayOpen(true);
    queueMicrotask(() => pumpQueueRef.current());
  }, [updateUpload]);

  const clearCompleted = useCallback(() => {
    commitUploads((current) => current.filter((item) => item.status !== "completed"));
  }, [commitUploads]);

  const dismissTray = useCallback(() => {
    commitUploads((current) => current.filter((item) => item.status === "pending" || item.status === "uploading"));
    setIsTrayOpen(false);
  }, [commitUploads]);

  useEffect(() => () => {
    controllersRef.current.forEach((controller) => controller.abort());
  }, []);

  // Enqueue/cancel consumers must not subscribe to every byte-progress update.
  const actions = useMemo<UploadActions>(() => ({
    setIsTrayOpen,
    enqueueFiles,
    enqueueGoogleDriveImports,
    enqueueGooglePhotosImports,
    enqueueGithubImports,
    cancelUpload,
    cancelAll,
    retryUpload,
    clearCompleted,
    dismissTray,
  }), [enqueueFiles, enqueueGoogleDriveImports, enqueueGooglePhotosImports, enqueueGithubImports, cancelUpload, cancelAll, retryUpload, clearCompleted, dismissTray]);
  const value = useMemo<UploadContextValue>(() => ({ ...actions, uploads, isTrayOpen }), [actions, uploads, isTrayOpen]);
  const hasPendingPhotosImport = uploads.some((upload) => upload.kind === "google-photos-import" && (upload.status === "pending" || upload.status === "uploading"));

  return <UploadActionsContext.Provider value={actions}>
    <PendingPhotosImportContext.Provider value={hasPendingPhotosImport}>
      <UploadContext.Provider value={value}>{children}</UploadContext.Provider>
    </PendingPhotosImportContext.Provider>
  </UploadActionsContext.Provider>;
}

export function useUploadActions() {
  const context = useContext(UploadActionsContext);
  if (!context) throw new Error("useUploadActions must be used inside UploadProvider.");
  return context;
}

export function useHasPendingPhotosImport() {
  return useContext(PendingPhotosImportContext);
}

export function useUploadManager() {
  const context = useContext(UploadContext);
  if (!context) throw new Error("useUploadManager must be used inside UploadProvider.");
  return context;
}
