
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiBaseUrl } from "@/lib/auth/config";
import { getImportAvailability, importSettingsQueryKeys } from "@/lib/api/import-settings";
import {
  disconnectGoogleDrive,
  getGoogleDriveAuthUrl,
  getGoogleDrivePickerAccessToken,
  getGoogleDriveStatus,
  type GoogleDriveFile,
} from "@/lib/api/integrations/google-drive/google-drive";
import { openNativeGooglePicker } from "@/lib/api/integrations/google-drive/google-picker";
import {
  createGooglePhotosPickerSession,
  getGooglePhotosAuthUrl,
  getGooglePhotosPickerStatus,
  getGooglePhotosStatus,
  listGooglePhotosPickerItems,
} from "@/lib/api/integrations/google-photos/google-photos";
import {
  disconnectGithub,
  getGithubAuthUrl,
  getGithubStatus,
  type GithubImportSelection,
} from "@/lib/api/integrations/github/github";
import { useToastStore } from "@/stores/toast.store";
import { useUploadManager } from "../UploadProvider";
import { GoogleDrivePickerModal } from "./google-drive/GoogleDrivePickerModal";
import { GithubRepoPickerModal } from "./github/GithubRepoPickerModal";
import type { FilesActions, ImportProvider } from "../files.types";
import { SourceBadge } from "../SourceBadge";
import styles from "../MyFiles.module.css";
import { formatFileSize } from "../file-format";

const providers: readonly {
  id: ImportProvider;
  title: string;
  description: string;
}[] = [
  {
    id: "google-drive",
    title: "Import Google Drive",
    description: "Import files and folders from your Google Drive account.",
  },
  {
    id: "google-photos",
    title: "Import Google Photos",
    description: "Import photos and videos from your Google Photos library.",
  },
  {
    id: "github",
    title: "Import GitHub Repo",
    description: "Import a repository from GitHub to your MeghVault.",
  },
];

type DriveOAuthMessage = {
  type: "GOOGLE_DRIVE_CONNECTED" | "GOOGLE_DRIVE_ERROR";
  error?: string;
};

type GithubOAuthMessage = {
  type: "GITHUB_INTEGRATION_CONNECTED" | "GITHUB_INTEGRATION_ERROR";
  error?: string;
};

function isDriveOAuthMessage(value: unknown): value is DriveOAuthMessage {
  if (typeof value !== "object" || value === null || !("type" in value))
    return false;
  return (
    value.type === "GOOGLE_DRIVE_CONNECTED" ||
    value.type === "GOOGLE_DRIVE_ERROR"
  );
}

function isGithubOAuthMessage(value: unknown): value is GithubOAuthMessage {
  if (typeof value !== "object" || value === null || !("type" in value))
    return false;
  return (
    value.type === "GITHUB_INTEGRATION_CONNECTED" ||
    value.type === "GITHUB_INTEGRATION_ERROR"
  );
}

function popupFeatures(width: number, height: number) {
  const left = Math.max(
    0,
    Math.round(window.screenX + (window.outerWidth - width) / 2),
  );
  const top = Math.max(
    0,
    Math.round(window.screenY + (window.outerHeight - height) / 2),
  );
  return (
    "popup=yes,width=" +
    width +
    ",height=" +
    height +
    ",left=" +
    left +
    ",top=" +
    top +
    ",resizable=yes,scrollbars=yes"
  );
}

function parseGoogleDurationMs(value?: string) {
  const match = value && /^(\d+(?:\.\d+)?)s$/.exec(value);
  if (!match) return undefined;
  const milliseconds = Number(match[1]) * 1_000;
  return Number.isFinite(milliseconds) ? milliseconds : undefined;
}

function currentTimeMs() {
  return Date.now();
}

function waitFor(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Operation cancelled.", "AbortError"));
      return;
    }
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    const abort = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(new DOMException("Operation cancelled.", "AbortError"));
    };
    signal.addEventListener("abort", abort, { once: true });
  });
}

export function ImportSources({
  onImport,
  targetDirId,
}: Pick<FilesActions, "onImport"> & { targetDirId: string | null }) {
  const queryClient = useQueryClient();
  const availability = useQuery({ queryKey: importSettingsQueryKeys.availability, queryFn: ({ signal }) => getImportAvailability(signal), staleTime: 15_000, refetchOnMount: "always", refetchOnWindowFocus: true, refetchInterval: 60_000, retry: false });
  const showSuccess = useToastStore((state) => state.showSuccess);
  const showError = useToastStore((state) => state.showError);
  const showInfo = useToastStore((state) => state.showInfo);
  const {
    uploads,
    enqueueGoogleDriveImports,
    enqueueGooglePhotosImports,
    enqueueGithubImports,
  } = useUploadManager();
  const [isConnecting, setIsConnecting] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isOpeningOfficialPicker, setIsOpeningOfficialPicker] = useState(false);
  const driveStatus = useQuery({ queryKey: ["google-drive", "status"], queryFn: ({ signal }) => getGoogleDriveStatus(signal), enabled: false });
  const photosStatus = useQuery({ queryKey: ["google-photos", "status"], queryFn: ({ signal }) => getGooglePhotosStatus(signal), enabled: false });
  const githubStatus = useQuery({ queryKey: ["github", "status"], queryFn: ({ signal }) => getGithubStatus(signal), enabled: false });
  const connectedEmail = driveStatus.data?.connected ? driveStatus.data.email ?? null : null;
  const photosEmail = photosStatus.data?.connected ? photosStatus.data.email ?? null : null;
  const githubUser = githubStatus.data?.connected ? githubStatus.data : null;
  const [photosBusy, setPhotosBusy] = useState<"connecting" | "picking" | "fetching" | null>(null);
  const hasPendingPhotosImport = uploads.some((upload) => upload.kind === "google-photos-import" && (upload.status === "pending" || upload.status === "uploading"));
  const [photosReadyToPick, setPhotosReadyToPick] = useState(false);
  const [isGithubConnecting, setIsGithubConnecting] = useState(false);
  const [isGithubPickerOpen, setIsGithubPickerOpen] = useState(false);
  const [isDriveDisconnecting, setIsDriveDisconnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const photosPopupRef = useRef<Window | null>(null);
  const githubPopupRef = useRef<Window | null>(null);
  const githubPopupCloseTimerRef = useRef<number | null>(null);
  const photosAbortRef = useRef<AbortController | null>(null);
  const connectingRef = useRef(false);
  const callbackHandledRef = useRef(false);
  const githubConnectingRef = useRef(false);
  const githubCallbackHandledRef = useRef(false);

  useEffect(() => () => {
    photosAbortRef.current?.abort();
    if (photosPopupRef.current && !photosPopupRef.current.closed) photosPopupRef.current.close();
  }, []);
  const readDriveStatus = useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: ["google-drive", "status"],
        queryFn: ({ signal }) => getGoogleDriveStatus(signal),
        retry: false,
        staleTime: 0,
      }),
    [queryClient],
  );

  const readGithubStatus = useCallback(
    () =>
      queryClient.fetchQuery({
        queryKey: ["github", "status"],
        queryFn: ({ signal }) => getGithubStatus(signal),
        retry: false,
        staleTime: 0,
      }),
    [queryClient],
  );

  const resetPopup = useCallback(() => {
    const popup = popupRef.current;
    popupRef.current = null;
    connectingRef.current = false;
    setIsConnecting(false);
    if (popup && !popup.closed) popup.close();
  }, []);

  const handleOAuthMessage = useCallback(
    async (message: DriveOAuthMessage) => {
      if (!connectingRef.current || callbackHandledRef.current) return;
      callbackHandledRef.current = true;

      if (message.type === "GOOGLE_DRIVE_ERROR") {
        showError({
          title: "Google Drive connection failed",
          message:
            message.error ||
            "The connection was cancelled. Try again when you’re ready.",
        });
        resetPopup();
        return;
      }

      try {
        const status = await readDriveStatus();
        if (!status.connected)
          throw new Error("Google Drive did not confirm the connection.");
        showSuccess({
          title: "Google Drive connected",
          message: "Choose files and folders to import.",
        });
        setIsPickerOpen(true);
      } catch (error) {
        showError({
          title: "Could not verify Google Drive",
          message:
            error instanceof Error
              ? error.message
              : "The connection could not be verified. Try again.",
        });
      } finally {
        resetPopup();
      }
    },
    [readDriveStatus, resetPopup, showError, showSuccess],
  );

  const resetGithubPopup = useCallback(() => {
    if (githubPopupCloseTimerRef.current !== null) {
      window.clearTimeout(githubPopupCloseTimerRef.current);
      githubPopupCloseTimerRef.current = null;
    }
    const popup = githubPopupRef.current;
    githubPopupRef.current = null;
    githubConnectingRef.current = false;
    setIsGithubConnecting(false);
    if (popup && !popup.closed) popup.close();
  }, []);

  const handleGithubOAuthMessage = useCallback(
    async (message: GithubOAuthMessage) => {
      if (!githubConnectingRef.current || githubCallbackHandledRef.current) return;
      githubCallbackHandledRef.current = true;

      if (message.type === "GITHUB_INTEGRATION_ERROR") {
        showError({
          title: "GitHub connection failed",
          message: message.error || "GitHub could not complete the connection. Please try again.",
        });
        resetGithubPopup();
        return;
      }

      try {
        const status = await readGithubStatus();
        if (!status.connected) throw new Error("GitHub did not confirm the connection.");
        queryClient.removeQueries({ queryKey: ["github", "repositories"] });
        setIsGithubPickerOpen(true);
        showSuccess({
          title: "GitHub connected",
          message: status.username ? `Connected as @${status.username}. Choose a repository to import.` : "Choose a repository to import.",
        });
      } catch (error) {
        showError({
          title: "Could not verify GitHub",
          message: error instanceof Error ? error.message : "The GitHub connection could not be verified. Try again.",
        });
      } finally {
        resetGithubPopup();
      }
    },
    [queryClient, readGithubStatus, resetGithubPopup, showError, showSuccess],
  );

  useEffect(() => {
    const allowedOrigins = new Set<string>([window.location.origin]);
    const apiBase = getApiBaseUrl();
    if (apiBase) {
      try {
        allowedOrigins.add(new URL(apiBase).origin);
      } catch {
        /* Invalid configuration is reported by the API call. */
      }
    }

    const onMessage = (event: MessageEvent<unknown>) => {
      if (
        !allowedOrigins.has(event.origin)
      ) return;
      if (event.source === popupRef.current && isDriveOAuthMessage(event.data)) {
        void handleOAuthMessage(event.data);
      } else if (
        event.source === githubPopupRef.current &&
        isGithubOAuthMessage(event.data)
      ) {
        void handleGithubOAuthMessage(event.data);
      }
    };
    window.addEventListener("message", onMessage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel("meghvault-oauth");
        channel.onmessage = (event: MessageEvent<unknown>) => {
          if (isDriveOAuthMessage(event.data))
            void handleOAuthMessage(event.data);
          else if (isGithubOAuthMessage(event.data))
            void handleGithubOAuthMessage(event.data);
        };
      }
    } catch {
      channel = null;
    }

    return () => {
      window.removeEventListener("message", onMessage);
      channel?.close();
    };
  }, [handleGithubOAuthMessage, handleOAuthMessage]);

  useEffect(() => {
    if (!isConnecting) return;
    const timer = window.setInterval(() => {
      const popup = popupRef.current;
      if (popup?.closed && !callbackHandledRef.current) {
        showError({
          title: "Google Drive connection closed",
          message:
            "The Google sign-in window was closed before the connection finished.",
        });
        resetPopup();
      }
    }, 400);
    return () => window.clearInterval(timer);
  }, [isConnecting, resetPopup, showError]);

  useEffect(() => {
    if (!isGithubConnecting) return;
    const timer = window.setInterval(() => {
      if (!githubPopupRef.current?.closed || githubCallbackHandledRef.current || githubPopupCloseTimerRef.current !== null) return;
      // OAuth callbacks postMessage immediately before closing. Give that message time to arrive,
      // then check the server session in case the browser suppressed the callback message.
      githubPopupCloseTimerRef.current = window.setTimeout(() => {
        githubPopupCloseTimerRef.current = null;
        if (!githubConnectingRef.current || githubCallbackHandledRef.current) return;
        githubCallbackHandledRef.current = true;
        void readGithubStatus().then((status) => {
          if (status.connected) {
            queryClient.removeQueries({ queryKey: ["github", "repositories"] });
            setIsGithubPickerOpen(true);
            showSuccess({
              title: "GitHub connected",
              message: status.username ? `Connected as @${status.username}. Choose a repository to import.` : "Choose a repository to import.",
            });
          } else {
            showInfo({ title: "GitHub connection closed", message: "The sign-in window closed before GitHub connected." });
          }
        }).catch((error: unknown) => {
          showError({
            title: "GitHub connection closed",
            message: error instanceof Error ? error.message : "The GitHub connection could not be verified.",
          });
        }).finally(resetGithubPopup);
      }, 1_500);
    }, 500);
    return () => window.clearInterval(timer);
  }, [isGithubConnecting, queryClient, readGithubStatus, resetGithubPopup, showError, showInfo, showSuccess]);

  useEffect(
    () => () => {
      if (popupRef.current && !popupRef.current.closed)
        popupRef.current.close();
      if (githubPopupRef.current && !githubPopupRef.current.closed)
        githubPopupRef.current.close();
      if (githubPopupCloseTimerRef.current !== null)
        window.clearTimeout(githubPopupCloseTimerRef.current);
    },
    [],
  );

  const connectOrOpenPicker = async () => {
    if (connectingRef.current) return;
    connectingRef.current = true;
    callbackHandledRef.current = false;
    setIsConnecting(true);

    // Open synchronously inside the click gesture so popup blockers do not discard the OAuth window.
    const popup = window.open(
      "about:blank",
      "meghvault-google-drive",
      popupFeatures(560, 700),
    );
    if (!popup) {
      connectingRef.current = false;
      setIsConnecting(false);
      showError({
        title: "Popup blocked",
        message:
          "Allow popups for this site, then choose Import Google Drive again.",
      });
      return;
    }
    popupRef.current = popup;

    try {
      const status = await readDriveStatus();
      if (status.connected) {
        popup.close();
        popupRef.current = null;
        connectingRef.current = false;
        setIsConnecting(false);
        setIsPickerOpen(true);
        return;
      }

      const authorizationUrl = await getGoogleDriveAuthUrl();
      if (popup.closed) {
        resetPopup();
        return;
      }
      popup.location.replace(authorizationUrl);
    } catch (error) {
      showError({
        title: "Could not start Google Drive",
        message:
          error instanceof Error
            ? error.message
            : "The connection could not be started. Please try again.",
      });
      resetPopup();
    }
  };

  const connectOrOpenGithubPicker = async () => {
    if (githubConnectingRef.current) return;
    githubConnectingRef.current = true;
    githubCallbackHandledRef.current = false;
    setIsGithubConnecting(true);

    // Reserve the popup during the click gesture to avoid browser popup blocking.
    const popup = window.open(
      "about:blank",
      "meghvault-github",
      popupFeatures(560, 700),
    );
    if (!popup) {
      githubConnectingRef.current = false;
      setIsGithubConnecting(false);
      showError({
        title: "Popup blocked",
        message: "Allow popups for this site, then choose Import GitHub Repo again.",
      });
      return;
    }
    githubPopupRef.current = popup;

    try {
      const status = await readGithubStatus();
      if (status.connected) {
        popup.close();
        githubPopupRef.current = null;
        githubConnectingRef.current = false;
        setIsGithubConnecting(false);
        queryClient.removeQueries({ queryKey: ["github", "repositories"] });
        setIsGithubPickerOpen(true);
        return;
      }

      const authorizationUrl = await getGithubAuthUrl();
      if (popup.closed) {
        resetGithubPopup();
        return;
      }
      popup.location.replace(authorizationUrl);
    } catch (error) {
      showError({
        title: "Could not start GitHub",
        message: error instanceof Error ? error.message : "GitHub could not complete the request. Please try again.",
      });
      resetGithubPopup();
    }
  };

  const queueGithubImport = (repositories: readonly GithubImportSelection[]) => {
    if (!repositories.length) return;
    enqueueGithubImports(repositories, targetDirId);
    showSuccess({
      title: "GitHub import queued",
      message: `${repositories.length} ${repositories.length === 1 ? "repository is" : "repositories are"} being added to ${targetDirId ? "this folder." : "My Drive."}`,
    });
    setIsGithubPickerOpen(false);
  };

  const disconnectDriveAccount = async () => {
    if (isDriveDisconnecting) return;
    setIsDriveDisconnecting(true);
    try {
      await disconnectGoogleDrive();
      await queryClient.cancelQueries({ queryKey: ["google-drive"] });
      setIsPickerOpen(false);
      queryClient.removeQueries({ queryKey: ["google-drive", "files"] });
      queryClient.setQueryData(["google-drive", "status"], { connected: false });
      showSuccess({ title: "Google Drive disconnected", message: "Saved connection cleared. Connect Google Drive again to choose an account. Your files are unchanged." });
    } catch (error) {
      showError({ title: "Could not disconnect Google Drive", message: error instanceof Error ? error.message : "Please try again." });
    } finally {
      setIsDriveDisconnecting(false);
    }
  };

  const disconnectGithubAccount = async () => {
    try {
      await disconnectGithub();
      await queryClient.cancelQueries({ queryKey: ["github", "status"] });
      queryClient.setQueryData(["github", "status"], { connected: false });
      queryClient.removeQueries({ queryKey: ["github", "repositories"] });
      setIsGithubPickerOpen(false);
      showSuccess({ title: "GitHub disconnected", message: "Your GitHub account was disconnected." });
    } catch (error) {
      showError({
        title: "Could not disconnect GitHub",
        message: error instanceof Error ? error.message : "GitHub could not complete the request. Please try again.",
      });
    }
  };

  const queueImport = (items: readonly GoogleDriveFile[]) => {
    if (!items.length) return;
    enqueueGoogleDriveImports(items, targetDirId);
    showSuccess({
      title: "Google Drive import queued",
      message:
        items.length +
        (items.length === 1 ? " item is" : " items are") +
        " being added to " +
        (targetDirId ? "this folder." : "My Drive."),
    });
    setIsPickerOpen(false);
  };

  const openOfficialPicker = async () => {
    if (isOpeningOfficialPicker) return;
    setIsOpeningOfficialPicker(true);
    try {
      const accessToken = await getGoogleDrivePickerAccessToken();
      setIsPickerOpen(false);
      await openNativeGooglePicker({
        accessToken,
        onPicked: (items) => queueImport(items),
      });
    } catch (error) {
      showError({
        title: "Could not open Google Picker",
        message:
          error instanceof Error
            ? error.message
            : "Google Drive could not open the official picker.",
      });
    } finally {
      setIsOpeningOfficialPicker(false);
    }
  };

  const waitForPhotosConnection = async (popup: Window, signal: AbortSignal) => {
    const deadline = currentTimeMs() + 3 * 60_000;
    let closedAt: number | null = null;
    let failedChecks = 0;

    while (currentTimeMs() < deadline) {
      await waitFor(1_500, signal);
      try {
        const status = await queryClient.fetchQuery({
          queryKey: ["google-photos", "status"],
          queryFn: () => getGooglePhotosStatus(signal),
          staleTime: 0,
          retry: false,
        });
        failedChecks = 0;
        if (status.connected) return status;
      } catch (error) {
        if (signal.aborted) throw error;
        if (++failedChecks >= 5) throw error;
      }

      if (popup.closed) {
        closedAt ??= currentTimeMs();
        if (currentTimeMs() - closedAt >= 6_000) {
          throw new Error("Google Photos was not connected. The sign-in window closed before authorization finished.");
        }
      }
    }
    throw new Error("Google Photos sign-in timed out. Please try again.");
  };

  const runGooglePhotosPicker = async (popup: Window, signal: AbortSignal) => {
    setPhotosBusy("picking");
    setPhotosReadyToPick(false);
    const session = await createGooglePhotosPickerSession(signal);
    if (popup.closed) throw new Error("The Google Photos picker window was closed before it opened.");
    popup.location.replace(session.pickerUri);
    showInfo({
      title: "Google Photos picker opened",
      message: "Choose photos or videos in Google Photos, then select Done to add them to your import queue.",
    });

    const timeoutMs = Math.min(parseGoogleDurationMs(session.pollingConfig?.timeoutIn) ?? 5 * 60_000, 5 * 60_000);
    if (timeoutMs <= 0) throw new Error("This Google Photos picker session has expired. Please start again.");
    const intervalMs = Math.max(1_000, Math.min(parseGoogleDurationMs(session.pollingConfig?.pollInterval) ?? 2_000, 10_000));
    const deadline = currentTimeMs() + timeoutMs;
    let popupClosedAt: number | null = null;
    let failedChecks = 0;

    while (currentTimeMs() < deadline) {
      await waitFor(intervalMs, signal);
      try {
        const status = await getGooglePhotosPickerStatus(session.sessionId, signal);
        failedChecks = 0;
        if (status.mediaItemsSet) {
          setPhotosBusy("fetching");
          const items = await listGooglePhotosPickerItems(session.sessionId, signal);
          if (popup && !popup.closed) popup.close();
          if (!items.length) {
            showInfo({ title: "No photos selected", message: "Choose photos or videos in Google Photos, then try importing again." });
            return;
          }
          enqueueGooglePhotosImports(items, targetDirId);
          showSuccess({
            title: "Google Photos import queued",
            message: `${items.length} ${items.length === 1 ? "photo or video is" : "photos and videos are"} queued for import.`,
          });
          return;
        }
      } catch (error) {
        if (signal.aborted) throw error;
        if (++failedChecks >= 5) throw error;
      }

      if (popup.closed) {
        popupClosedAt ??= currentTimeMs();
        if (currentTimeMs() - popupClosedAt >= 20_000) {
          showInfo({ title: "Google Photos picker closed", message: "No completed selection was found. You can start another import at any time." });
          return;
        }
      } else {
        popupClosedAt = null;
      }
    }
    throw new Error("Google Photos selection timed out. Please start the import again.");
  };

  const connectOrOpenPhotosPicker = async () => {
    if (photosAbortRef.current || photosBusy !== null || hasPendingPhotosImport) return;

    // Acquire the synchronous guard before opening a window or starting I/O.
    const controller = new AbortController();
    photosAbortRef.current = controller;
    setPhotosBusy("connecting");
    setPhotosReadyToPick(false);

    try {
      // Keep this within the user gesture; no await before reserving the popup.
      const popup = window.open("about:blank", "meghvault-google-photos", popupFeatures(560, 700));
      if (!popup) {
        showError({ title: "Pop-up blocked", message: "Allow pop-ups for this site to connect to Google Photos and open its picker." });
        return;
      }
      photosPopupRef.current = popup;
      const status = await queryClient.fetchQuery({
        queryKey: ["google-photos", "status"],
        queryFn: () => getGooglePhotosStatus(controller.signal),
        staleTime: 0,
        retry: false,
      });
      if (status.connected) {
        await runGooglePhotosPicker(popup, controller.signal);
        return;
      }

      const authorizationUrl = await getGooglePhotosAuthUrl(controller.signal);
      if (popup.closed) throw new Error("The Google Photos sign-in window was closed before it started.");
      popup.location.replace(authorizationUrl);
      const connection = await waitForPhotosConnection(popup, controller.signal);
      setPhotosReadyToPick(true);
      popup.close();
      showSuccess({
        title: "Google Photos connected",
        message: connection.email ? `Connected as ${connection.email}.` : "Your Google Photos account is connected.",
      });
      showInfo({ title: "Ready to import", message: "Choose Import Google Photos again to open the picker." });
    } catch (error) {
      if (!controller.signal.aborted) {
        showError({
          title: "Google Photos import failed",
          message: error instanceof Error ? error.message : "Google Photos could not complete the request. Please try again.",
        });
      }
    } finally {
      if (photosAbortRef.current === controller) photosAbortRef.current = null;
      if (photosPopupRef.current && !photosPopupRef.current.closed) photosPopupRef.current.close();
      photosPopupRef.current = null;
      setPhotosBusy(null);
    }
  };

  return (
    <>
      {availability.data?.bandwidth ? <p className={styles.importAllowance} role="status">
        <strong>Import allowance</strong><span>{formatFileSize(availability.data.bandwidth.availableInBytes)} of {formatFileSize(availability.data.bandwidth.maximumInBytes)} remaining</span>
        <span>Renews {new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(availability.data.bandwidth.resetsAt))}</span>
      </p> : null}
      <section
        className={styles.importGrid}
        aria-label="Import from your cloud accounts"
      >
        {providers.map((provider) => {
          const isDrive = provider.id === "google-drive";
          const isPhotos = provider.id === "google-photos";
          const isGithub = provider.id === "github";
          const isPhotosBusy = isPhotos && (photosBusy !== null || hasPendingPhotosImport);
          const available = !availability.isError && availability.data?.providers[provider.id] === true;
          const disabled = !available || (isDrive ? isConnecting : isPhotos ? isPhotosBusy : isGithub ? isGithubConnecting : !onImport);
          return (
            <button
              key={provider.id}
              type="button"
              disabled={disabled}
              aria-busy={isDrive ? isConnecting : isPhotos ? isPhotosBusy : isGithub ? isGithubConnecting : undefined}
              onClick={() => isDrive ? void connectOrOpenPicker() : isPhotos ? void connectOrOpenPhotosPicker() : isGithub ? void connectOrOpenGithubPicker() : onImport?.(provider.id)}
              className={styles.importCard + " " + styles[provider.id]}
              data-radius-surface="card"
              data-import-unavailable={!available || undefined}
            >
              <span className={styles.importIcon}>
                <SourceBadge source={provider.id} compact />
              </span>
              <span className={styles.importCopy}>
                <strong>
                  {isDrive && isConnecting
                    ? "Connecting to Google Drive…"
                    : isPhotos && photosBusy === "connecting"
                      ? "Connecting to Google Photos…"
                      : isPhotos && photosBusy === "picking"
                        ? "Waiting for Google Photos selection…"
                        : isPhotos && photosBusy === "fetching"
                          ? "Loading selected photos…"
                          : isPhotos && hasPendingPhotosImport
                            ? "Importing Google Photos…"
                          : isPhotos && photosReadyToPick
                            ? "Choose from Google Photos"
                        : isGithub && isGithubConnecting
                          ? "Connecting to GitHub…"
                            : provider.title}
                </strong>
                <span>
                  {!available
                    ? availability.isPending ? "Checking availability…" : availability.isError ? "Import availability could not be checked. Try again shortly." : `Disabled · ${availability.data?.message}`
                    : isDrive && connectedEmail
                    ? "Connected as " +
                      connectedEmail +
                      " · " +
                      provider.description
                    : isPhotos && photosEmail
                      ? "Connected as " + photosEmail + " · " + provider.description
                      : provider.description}
                </span>
              </span>
            </button>
          );
        })}
      </section>
      {isPickerOpen ? (
        <GoogleDrivePickerModal
          isOpen={isPickerOpen}
          accountEmail={connectedEmail}
          onClose={() => setIsPickerOpen(false)}
          onImport={queueImport}
          onOpenOfficialPicker={openOfficialPicker}
          isOpeningOfficialPicker={isOpeningOfficialPicker}
          onDisconnect={() => void disconnectDriveAccount()}
          isDisconnecting={isDriveDisconnecting}
        />
      ) : null}
      {isGithubPickerOpen ? (
        <GithubRepoPickerModal
          isOpen={isGithubPickerOpen}
          connectedUser={githubUser}
          onClose={() => setIsGithubPickerOpen(false)}
          onDisconnect={() => void disconnectGithubAccount()}
          onImport={queueGithubImport}
        />
      ) : null}
    </>
  );
}
