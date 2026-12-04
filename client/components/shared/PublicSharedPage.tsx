
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { FileIcon } from "react-file-icon";
import {
  ArrowDownToLine, ArrowLeft, ChevronRight, Clock3, File as FileGlyph, FileText, Folder, FolderOpen,
  HardDriveDownload, Image as ImageGlyph, KeyRound, LoaderCircle, LockKeyhole, Music2, RefreshCw,
  Search, ShieldCheck, Video, X,
} from "lucide-react";
import {
  getPublicShareFolderDownloadUrl, getPublicShareInfo, getPublicShareStreamUrl, importPublicSharedAsset,
  SharedRequestError, verifyPublicSharePassword, type PublicShareInfo,
} from "@/lib/api/shared";
import { getApiBaseUrl } from "@/lib/auth/config";
import { getFileTypeIcon } from "@/lib/files/file-type-icon";
import { formatFileSize } from "@/components/files/file-format";
import type { ByteSize } from "@/components/files/files.types";
import { useToastStore } from "@/stores/toast.store";
import styles from "./PublicSharedPage.module.css";

/* Protected stream previews and API-hosted profile images cannot use Next image optimization. */


type ShareResult = Extract<PublicShareInfo, { requiresPassword: false }>;
type PublicFile = { id: string; name: string; extension?: string; size?: ByteSize; source?: string };
type PreviewKind = "image" | "video" | "audio" | "pdf" | "text" | "unsupported";
type PublicPageError = { kind: "expired" | "restricted" | "unavailable"; message: string };
const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

const SOURCE_LABELS: Record<string, string> = {
  meghvault: "MeghVault", "google-drive": "Google Drive", "google-photos": "Google Photos", github: "GitHub", instagram: "Instagram",
};

function readStoredTicket(token: string) {
  if (typeof window === "undefined" || !token) return "";
  try { return window.sessionStorage.getItem(`share_ticket_${token}`) ?? ""; } catch { return ""; }
}

function formatSize(size: ByteSize) {
  return formatFileSize(size);
}

function getPreviewKind(name: string): PreviewKind {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"].includes(extension)) return "image";
  if (["mp4", "webm", "mov", "m4v", "ogv"].includes(extension)) return "video";
  if (["mp3", "wav", "ogg", "m4a", "aac", "flac"].includes(extension)) return "audio";
  if (extension === "pdf") return "pdf";
  if (["txt", "md", "csv", "json", "log"].includes(extension)) return "text";
  return "unsupported";
}

function sourceLabel(source?: string) { return SOURCE_LABELS[source ?? "meghvault"] ?? "MeghVault"; }

function avatarUrl(value: string | null) {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  const base = getApiBaseUrl().replace(/\/api\/?$/i, "");
  return base ? `${base}${value.startsWith("/") ? value : `/${value}`}` : value;
}

function FileGlyphFor({ name }: { name: string }) { return <FileIcon {...getFileTypeIcon(name)} />; }

function BrandHeader({ owner, isLoggedIn }: { owner?: ShareResult["owner"]; isLoggedIn?: boolean }) {
  const image = owner ? avatarUrl(owner.avatar) : null;
  return (
    <header className={styles.topbar}>
      <Link className={styles.brand} to={isLoggedIn ? "/" : "/auth"} aria-label="MeghVault">
        <img src="/icons/meghvault-logo.svg" alt="" width={34} height={34} /><span>MeghVault</span>
      </Link>
      {owner ? (
        <div className={styles.ownerBadge}><span>Shared by</span>{image ? <>{/* Profile images are served by the configured API host and must stay unoptimized. */}<img src={image} alt="" width={32} height={32} loading="lazy" referrerPolicy="no-referrer" /></> : <span className={styles.ownerInitial}>{owner.name.slice(0, 1).toUpperCase()}</span>}<strong>{owner.name}</strong></div>
      ) : <span className={styles.secureLabel}><ShieldCheck aria-hidden="true" />Secure sharing</span>}
    </header>
  );
}

function StatusPage({ title, message, icon: Icon, action }: { title: string; message: string; icon: typeof Clock3; action?: ReactNode }) {
  return <main className={styles.page}><div className={styles.shell}><BrandHeader /><section className={styles.statusCard} aria-labelledby="share-status-title"><span className={styles.statusIcon}><Icon aria-hidden="true" /></span><p className={styles.eyebrow}>Shared item</p><h1 id="share-status-title">{title}</h1><p className={styles.statusMessage}>{message}</p>{action}</section></div></main>;
}

function PreviewContent({ token, file, ticket }: { token: string; file: PublicFile; ticket: string }) {
  const kind = getPreviewKind(file.name);
  const isChild = file.id !== "root";
  const url = getPublicShareStreamUrl(token, { fileId: isChild ? file.id : undefined, ticket: ticket || null });
  if (kind === "image") return <>{/* The protected stream is served by the API and is not an optimizable Next image. */}<img className={styles.previewImage} src={url} alt={file.name} /></>;
  if (kind === "video") return <video className={styles.previewMedia} src={url} controls playsInline>Your browser cannot play this video.</video>;
  if (kind === "audio") return <audio className={styles.audioPlayer} src={url} controls>Your browser cannot play this audio.</audio>;
  if (kind === "pdf" || kind === "text") return <iframe className={styles.previewFrame} src={url} title={`Preview of ${file.name}`} />;
  return <div className={styles.unsupportedPreview}><span><FileText aria-hidden="true" /></span><strong>Preview isn’t available for this file type</strong><p>Download the file to open it on your device.</p></div>;
}

export function PublicSharedPage() {
  const params = useParams<{ token?: string }>();
  const token = typeof params.token === "string" ? params.token : "";
  return <QueryProvider key={token}><PublicShareContent token={token} /></QueryProvider>;
}

function PublicShareContent({ token }: { token: string }) {
  const [ticket, setTicket] = useState(() => readStoredTicket(token));
  const ticketReady = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  const [subDirId, setSubDirId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<PublicFile | null>(null);
  const [search, setSearch] = useState("");
  const [password, setPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const verifyMutation = useMutation({ mutationFn: (key: string) => verifyPublicSharePassword(token, key), gcTime: 0 });
  const importMutation = useMutation({
    mutationFn: (resource: ShareResult["resource"]) => importPublicSharedAsset(resource.type, resource.id, ticket),
    gcTime: 0,
  });
  const isVerifying = verifyMutation.isPending;
  const isImporting = importMutation.isPending;
  const notifySuccess = useToastStore((state) => state.showSuccess);
  const notifyError = useToastStore((state) => state.showError);
  const shareQuery = useQuery({
    queryKey: ["public-share", token, subDirId, ticket],
    queryFn: ({ signal }) => getPublicShareInfo(token, subDirId, ticket, signal),
    enabled: Boolean(token) && ticketReady,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    // Replacing the media tree on tab focus would interrupt playback.
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!ticket || !token) return;
    const timeoutId = window.setTimeout(() => {
      try { window.sessionStorage.removeItem(`share_ticket_${token}`); } catch { /* The password form remains available for this visit. */ }
      setTicket("");
    }, 110_000);
    return () => window.clearTimeout(timeoutId);
  }, [ticket, token]);

  const data = shareQuery.data ?? null;
  const error = shareQuery.error;
  const pageError: PublicPageError | null = !error ? null
    : error instanceof SharedRequestError && error.status === 410
      ? { kind: "expired", message: "This link has expired and is no longer available." }
      : error instanceof SharedRequestError && error.requiresAuth
        ? { kind: "restricted", message: error.message }
        : { kind: "unavailable", message: error.message || "Could not open this shared item." };
  const isLoading = Boolean(token) && (!ticketReady || shareQuery.isPending);

  const payload = data && !data.requiresPassword ? data : null;
  const folderContents = payload?.directoryContents ?? null;
  const filteredDirectories = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (folderContents?.directories ?? []).filter((item) => !query || item.name.toLocaleLowerCase().includes(query));
  }, [folderContents?.directories, search]);
  const filteredFiles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (folderContents?.files ?? []).filter((item) => !query || item.name.toLocaleLowerCase().includes(query));
  }, [folderContents?.files, search]);

  async function handleVerifyPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.trim().length < 8 || !token || isVerifying) return;
    setPasswordError("");
    try {
      const result = await verifyMutation.mutateAsync(password);
      if (!result.verified || !result.authTicket) throw new Error("The security key could not unlock this link.");
      try { window.sessionStorage.setItem(`share_ticket_${token}`, result.authTicket); } catch { /* Keep the ticket in memory for this visit. */ }
      setPassword("");
      setTicket(result.authTicket);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "Could not verify the security key.");
    } finally { verifyMutation.reset(); }
  }

  async function handleImport() {
    if (!payload || isImporting) return;
    try {
      const result = await importMutation.mutateAsync(payload.resource);
      notifySuccess({ title: "Imported to My Drive", message: result.message ?? `“${payload.resource.name}” was added to your drive.` });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not import this shared item.";
      notifyError({ title: "Import failed", message });
    } finally { importMutation.reset(); }
  }

  function openFolder(id: string) {
    setSelectedFile(null);
    setSearch("");
    setSubDirId(id);
  }

  if (isLoading && !data && !pageError) return <main className={styles.page}><div className={styles.shell}><BrandHeader /><div className={styles.loading} role="status"><LoaderCircle aria-hidden="true" />Checking this secure link…</div></div></main>;
  if (pageError?.kind === "expired") return <StatusPage title="Share link expired" message={pageError.message} icon={Clock3} action={<Link to="/auth" className={styles.secondaryAction}><ArrowLeft aria-hidden="true" />Back to MeghVault</Link>} />;
  if (pageError?.kind === "restricted") return <StatusPage title="Sign in to view this item" message={pageError.message || "This link is restricted to invited MeghVault accounts."} icon={LockKeyhole} action={<Link to={`/auth?returnTo=${encodeURIComponent(`/share/${token}`)}`} className={styles.primaryAction}>Sign in to MeghVault</Link>} />;
  if (pageError || !data) return <StatusPage title="This item isn’t available" message={pageError?.message ?? "The link may have been removed or the item deleted."} icon={ShieldCheck} action={<button className={styles.secondaryAction} type="button" onClick={() => void shareQuery.refetch()}><RefreshCw aria-hidden="true" />Try again</button>} />;

  if (data.requiresPassword) return (
    <main className={styles.page}><div className={styles.shell}><BrandHeader /><section className={styles.statusCard} aria-labelledby="password-title">
      <span className={`${styles.statusIcon} ${styles.lockIcon}`}><KeyRound aria-hidden="true" /></span><p className={styles.eyebrow}>Password-protected link</p>
      <h1 id="password-title">Unlock {data.resourceName}</h1><p className={styles.statusMessage}><strong>{data.ownerName}</strong> shared this item with a security key. Enter it to continue.</p>
      <form className={styles.passwordForm} onSubmit={handleVerifyPassword}>
        <label htmlFor="share-password">Security key</label>
        <div className={styles.passwordInputWrap}><LockKeyhole aria-hidden="true" /><input autoComplete="current-password" autoFocus id="share-password" type="password" value={password} onChange={(event) => { setPassword(event.target.value); setPasswordError(""); }} placeholder="Enter security key (at least 8 characters)" minLength={8} maxLength={128} required /></div>
        {passwordError ? <p className={styles.formError} role="alert">{passwordError}</p> : null}
        <button className={styles.primaryAction} type="submit" disabled={isVerifying || password.trim().length < 8}>{isVerifying ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <KeyRound aria-hidden="true" />}{isVerifying ? "Checking key…" : "Unlock item"}</button>
      </form>
    </section></div></main>
  );

  const resource = data.resource;
  const isFolder = resource.type === "directory";
  const allowDownload = data.linkSettings.allowDownload !== false;
  const canImport = data.isLoggedIn && (Boolean(data.currentUserRole) || (data.linkSettings.visibility === "public" && allowDownload));
  const rootFile: PublicFile = { id: "root", name: resource.name, extension: resource.extension, size: resource.size, source: resource.source };
  const fileToPreview = selectedFile ?? (!isFolder ? rootFile : null);
  const folderDownloadUrl = isFolder ? getPublicShareFolderDownloadUrl(token, ticket) : "";
  const breadcrumbs = folderContents?.breadcrumbs ?? [];
  const totalCount = (folderContents?.directories.length ?? 0) + (folderContents?.files.length ?? 0);

  return (
    <main className={styles.page}><div className={styles.shell}>
      <BrandHeader owner={data.owner} isLoggedIn={data.isLoggedIn} />
      <section className={styles.resourceHero} aria-labelledby="resource-title">
        <span className={styles.heroIcon}>{isFolder ? <FolderOpen aria-hidden="true" /> : <FileGlyphFor name={resource.name} />}</span>
        <div className={styles.heroCopy}><p className={styles.eyebrow}>{isFolder ? "Shared folder" : "Shared file"}</p><h1 id="resource-title" title={resource.name}>{resource.name}</h1>
          <div className={styles.resourceMeta}><span>{isFolder ? `${totalCount} ${totalCount === 1 ? "item" : "items"}` : formatSize(resource.size)}</span><span className={styles.metaDot} aria-hidden="true" /><span>{sourceLabel(resource.source)}</span>
            {data.linkSettings.expiresAt ? <><span className={styles.metaDot} aria-hidden="true" /><span>Expires {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(data.linkSettings.expiresAt))}</span></> : null}
          </div>
        </div>
        <div className={styles.heroActions}>
          {canImport ? <button type="button" className={styles.primaryAction} onClick={handleImport} disabled={isImporting}>{isImporting ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <HardDriveDownload aria-hidden="true" />}{isImporting ? "Importing…" : "Add to My Drive"}</button> : null}
          {allowDownload ? <a className={styles.secondaryAction} href={isFolder ? folderDownloadUrl : getPublicShareStreamUrl(token, { action: "download", ticket })} download={isFolder ? `${resource.name}.zip` : resource.name}><ArrowDownToLine aria-hidden="true" />{isFolder ? "Download folder" : "Download"}</a> : null}
        </div>
      </section>

      {isFolder ? <section className={styles.folderSection} aria-label={`Contents of ${resource.name}`}>
        <nav className={styles.breadcrumbs} aria-label="Folder path"><FolderOpen aria-hidden="true" />
          {breadcrumbs.map((crumb, index) => {
            const current = index === breadcrumbs.length - 1;
            return <span className={styles.crumbGroup} key={crumb.id}>{index > 0 ? <ChevronRight aria-hidden="true" /> : null}{current ? <span aria-current="page">{crumb.name}</span> : <button type="button" onClick={() => openFolder(index === 0 ? "" : crumb.id)}>{crumb.name}</button>}</span>;
          })}
        </nav>
        <div className={styles.folderToolbar}><div className={styles.searchField}><Search aria-hidden="true" /><input aria-label="Search this folder" placeholder="Search this folder" type="search" value={search} onChange={(event) => setSearch(event.target.value)} />{search ? <button aria-label="Clear search" type="button" onClick={() => setSearch("")}><X aria-hidden="true" /></button> : null}</div><span className={styles.itemCount}>{filteredDirectories.length + filteredFiles.length} items</span></div>
        {isLoading ? <div className={styles.inlineLoading} role="status"><LoaderCircle className={styles.spinner} />Loading folder…</div> : null}
        {!isLoading && !filteredDirectories.length && !filteredFiles.length ? <div className={styles.emptyFolder}><Folder aria-hidden="true" /><strong>{search ? "No matching items" : "This folder is empty"}</strong><span>{search ? "Try a different search." : "There are no shared files or folders here."}</span></div> : null}
        <div className={styles.itemList}>
          {filteredDirectories.map((item) => <div className={styles.itemRow} key={`dir-${item.id}`}>
            <button className={styles.itemMain} type="button" onClick={() => openFolder(item.id)}><span className={`${styles.itemIcon} ${styles.folderItemIcon}`}><Folder aria-hidden="true" /></span><span className={styles.itemCopy}><strong>{item.name}</strong><span>Folder · {sourceLabel(item.source)}</span></span><ChevronRight className={styles.itemArrow} aria-hidden="true" /></button>
            {allowDownload ? <a className={styles.iconAction} href={getPublicShareFolderDownloadUrl(token, ticket, item.id)} download={`${item.name}.zip`} aria-label={`Download shared folder ${item.name}`}><ArrowDownToLine aria-hidden="true" /></a> : null}
          </div>)}
          {filteredFiles.map((item) => <div className={styles.itemRow} key={`file-${item.id}`}>
            <button className={styles.itemMain} type="button" onClick={() => setSelectedFile({ id: item.id, name: item.name, extension: item.extension, size: item.size, source: item.source })}><span className={styles.itemIcon}><FileGlyphFor name={item.name} /></span><span className={styles.itemCopy}><strong>{item.name}</strong><span>{formatSize(item.size ?? 0)} · {sourceLabel(item.source)}</span></span><ChevronRight className={styles.itemArrow} aria-hidden="true" /></button>
            {allowDownload ? <a className={styles.iconAction} href={getPublicShareStreamUrl(token, { fileId: item.id, action: "download", ticket })} download={item.name} aria-label={`Download ${item.name}`}><ArrowDownToLine aria-hidden="true" /></a> : null}
          </div>)}
        </div>
      </section> : null}

      {fileToPreview ? <section className={styles.previewSection} aria-label={`Preview of ${fileToPreview.name}`}>
        <div className={styles.previewHeader}><span className={styles.previewHeadingIcon}>{getPreviewKind(fileToPreview.name) === "image" ? <ImageGlyph aria-hidden="true" /> : getPreviewKind(fileToPreview.name) === "video" ? <Video aria-hidden="true" /> : getPreviewKind(fileToPreview.name) === "audio" ? <Music2 aria-hidden="true" /> : <FileGlyph aria-hidden="true" />}</span>
          <div><strong>{fileToPreview.name}</strong><span>{formatSize(fileToPreview.size ?? 0)}</span></div>{selectedFile ? <button type="button" className={styles.closePreview} onClick={() => setSelectedFile(null)} aria-label="Close preview"><X aria-hidden="true" /></button> : null}
        </div>
        <div className={`${styles.previewStage} ${getPreviewKind(fileToPreview.name) === "unsupported" ? styles.previewUnsupportedStage : ""}`}>
          <PreviewContent token={token} file={{ ...fileToPreview, id: fileToPreview.id === "root" ? resource.id : fileToPreview.id }} ticket={ticket} />
          {getPreviewKind(fileToPreview.name) === "unsupported" && allowDownload ? <a className={styles.primaryAction} href={getPublicShareStreamUrl(token, { fileId: fileToPreview.id === "root" ? undefined : fileToPreview.id, action: "download", ticket })} download={fileToPreview.name}><ArrowDownToLine aria-hidden="true" />Download file</a> : null}
        </div>
      </section> : null}

      <footer className={styles.securityFootnote}><ShieldCheck aria-hidden="true" /><span>Access is checked by MeghVault. {data.linkSettings.visibility === "restricted" ? "Only invited people can open this link." : "This link is available to anyone who has it."}</span></footer>
    </div></main>
  );
}
