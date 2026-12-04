
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Archive,
  Check,
  FileArchive,
  Folder,
  GitBranch,
  GitFork,
  Globe,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Search,
  Star,
  X,
} from "lucide-react";
import { listGithubRepositories, type GithubConnection, type GithubImportFormat, type GithubImportSelection, type GithubRepository } from "@/lib/api/integrations/github/github";
import { SourceBadge } from "../../SourceBadge";
import styles from "./GithubRepoPickerModal.module.css";

type GithubRepoPickerModalProps = {
  isOpen: boolean;
  connectedUser: GithubConnection | null;
  onClose: () => void;
  onDisconnect: () => void;
  onImport: (repositories: readonly GithubImportSelection[]) => void;
};

type RepoFilter = "all" | "public" | "private" | "forks" | "sources";
type SelectedRepository = { repository: GithubRepository; branch: string; format: GithubImportFormat };

const PER_PAGE = 100;
const filters: { id: RepoFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "public", label: "Public" },
  { id: "private", label: "Private" },
  { id: "forks", label: "Forks" },
  { id: "sources", label: "Sources" },
];
const languageColors: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572a5", Java: "#b07219",
  Go: "#00add8", Rust: "#dea584", HTML: "#e34c26", CSS: "#563d7c", Ruby: "#701516",
  Swift: "#f05138", Kotlin: "#a97bff", Shell: "#89e051", Vue: "#41b883", Svelte: "#ff3e00",
};
const subscribeToHydration = () => () => undefined;
const getClientMountedSnapshot = () => true;
const getServerMountedSnapshot = () => false;

function formatUpdatedAt(value?: string) {
  if (!value) return "Updated date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Updated date unavailable";
  return `Updated ${new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)}`;
}

function matchesFilter(repository: GithubRepository, filter: RepoFilter) {
  if (filter === "public") return !repository.isPrivate;
  if (filter === "private") return repository.isPrivate;
  if (filter === "forks") return repository.isFork;
  if (filter === "sources") return !repository.isFork;
  return true;
}

export function GithubRepoPickerModal({ isOpen, connectedUser, onClose, onDisconnect, onImport }: GithubRepoPickerModalProps) {
  const mounted = useSyncExternalStore(subscribeToHydration, getClientMountedSnapshot, getServerMountedSnapshot);
  const [searchInput, setSearchInput] = useState("");
  const [activeFilter, setActiveFilter] = useState<RepoFilter>("all");
  const [format, setFormat] = useState<GithubImportFormat>("folder");
  const [selected, setSelected] = useState<Map<string, SelectedRepository>>(() => new Map());
  const deferredSearch = useDeferredValue(searchInput.trim().slice(0, 120));
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const repositoryQuery = useInfiniteQuery({
    queryKey: ["github", "repositories", deferredSearch],
    queryFn: ({ pageParam, signal }) => listGithubRepositories({ page: pageParam, perPage: PER_PAGE, search: deferredSearch }, signal),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.page + 1 : undefined,
    enabled: isOpen,
    staleTime: 30_000,
    retry: 1,
  });

  const repositories = useMemo(
    () => repositoryQuery.data?.pages.flatMap((page) => page.repos) ?? [],
    [repositoryQuery.data],
  );
  const filteredRepositories = useMemo(
    () => repositories.filter((repository) => matchesFilter(repository, activeFilter)),
    [repositories, activeFilter],
  );
  const selectedOnPage = filteredRepositories.filter((repository) => selected.has(repository.id)).length;
  const isAllSelected = filteredRepositories.length > 0 && selectedOnPage === filteredRepositories.length;

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  const toggleRepository = (repository: GithubRepository) => {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(repository.id)) next.delete(repository.id);
      else next.set(repository.id, { repository, branch: repository.defaultBranch, format });
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (!filteredRepositories.length) return;
    setSelected((current) => {
      const next = new Map(current);
      if (isAllSelected) filteredRepositories.forEach((repository) => next.delete(repository.id));
      else filteredRepositories.forEach((repository) => {
        if (!next.has(repository.id)) next.set(repository.id, { repository, branch: repository.defaultBranch, format });
      });
      return next;
    });
  };

  const updateFormat = (nextFormat: GithubImportFormat) => {
    setFormat(nextFormat);
    setSelected((current) => new Map(Array.from(current, ([id, item]) => [id, { ...item, format: nextFormat }])));
  };

  const submitImport = () => {
    if (!selected.size) return;
    const repositoriesToImport = Array.from(selected.values()).map(({ repository, branch, format: itemFormat }) => ({
      id: repository.id,
      name: repository.name,
      fullName: repository.fullName,
      owner: repository.owner,
      defaultBranch: repository.defaultBranch,
      branch: branch || repository.defaultBranch,
      format: itemFormat,
      sizeKb: repository.sizeKb,
    }));
    onImport(repositoriesToImport);
  };

  const queryError = repositoryQuery.error instanceof Error
    ? repositoryQuery.error.message
    : "Repositories could not be loaded. Try again.";

  return createPortal(
    <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className={styles.panel} role="dialog" aria-modal="true" aria-labelledby="github-picker-title">
        <header className={styles.header}>
          <div className={styles.identity}>
            <span className={styles.githubMark}><SourceBadge source="github" compact /></span>
            <div className={styles.headingCopy}>
              <h2 id="github-picker-title">Import from GitHub</h2>
              <span>
                {connectedUser?.username ? `@${connectedUser.username}` : "Connected GitHub account"}
                {connectedUser?.email ? ` · ${connectedUser.email}` : ""}
              </span>
            </div>
          </div>
          <div className={styles.headerActions}>
            <button className={styles.disconnectButton} type="button" onClick={onDisconnect} title="Disconnect GitHub">
              <LogOut aria-hidden="true" /><span>Disconnect</span>
            </button>
            <button ref={closeButtonRef} className={styles.closeButton} type="button" onClick={onClose} aria-label="Close GitHub repository picker"><X aria-hidden="true" /></button>
          </div>
        </header>

        <div className={styles.toolbar}>
          <div className={styles.search}>
            <Search aria-hidden="true" />
            <input type="search" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search repositories, descriptions…" aria-label="Search GitHub repositories" />
            {searchInput ? <button type="button" onClick={() => setSearchInput("")} aria-label="Clear repository search"><X aria-hidden="true" /></button> : null}
          </div>
          <div className={styles.formatGroup} role="group" aria-label="Repository import format">
            <span>Import as</span>
            <button className={format === "folder" ? styles.formatActive : ""} type="button" aria-pressed={format === "folder"} onClick={() => updateFormat("folder")}><Folder aria-hidden="true" />Folder</button>
            <button className={format === "zip" ? styles.formatActive : ""} type="button" aria-pressed={format === "zip"} onClick={() => updateFormat("zip")}><FileArchive aria-hidden="true" />ZIP</button>
          </div>
        </div>

        <nav className={styles.filters} aria-label="Filter repositories">
          {filters.map((filter) => (
            <button key={filter.id} type="button" className={activeFilter === filter.id ? styles.filterActive : ""} aria-pressed={activeFilter === filter.id} onClick={() => setActiveFilter(filter.id)}>
              {filter.label}<span>{repositories.filter((repository) => matchesFilter(repository, filter.id)).length}</span>
            </button>
          ))}
          <span className={styles.loadedCount}>{repositories.length}{repositoryQuery.hasNextPage ? "+" : ""} loaded</span>
        </nav>

        <div className={styles.selectionBar}>
          <button className={styles.selectAll} type="button" disabled={!filteredRepositories.length} onClick={toggleSelectAll} aria-pressed={isAllSelected}>
            <span className={isAllSelected ? styles.checkedBox : styles.checkbox}>{isAllSelected ? <Check aria-hidden="true" /> : null}</span>
            {isAllSelected ? "Clear loaded selection" : `Select loaded (${filteredRepositories.length})`}
          </button>
          <span>{selected.size} selected</span>
        </div>

        <div className={styles.content} aria-live="polite">
          {repositoryQuery.isLoading ? (
            <div className={styles.state}><LoaderCircle className={styles.spinner} aria-hidden="true" /><strong>Loading your repositories</strong><span>Fetching repositories available to this GitHub account.</span></div>
          ) : repositoryQuery.isError ? (
            <div className={styles.state}><AlertCircle aria-hidden="true" /><strong>Couldn’t load repositories</strong><span>{queryError}</span><button className={styles.retryButton} type="button" onClick={() => void repositoryQuery.refetch()}><RefreshCw aria-hidden="true" />Try again</button></div>
          ) : filteredRepositories.length === 0 ? (
            <div className={styles.state}><SourceBadge source="github" compact /><strong>No repositories found</strong><span>{searchInput ? "Try a different search or clear the current filter." : "This GitHub account has no repositories in this view."}</span></div>
          ) : (
            <div className={styles.repoGrid}>
              {filteredRepositories.map((repository) => {
                const isSelected = selected.has(repository.id);
                return (
                  <button key={repository.id} type="button" className={`${styles.repoCard} ${isSelected ? styles.repoSelected : ""}`} aria-pressed={isSelected} onClick={() => toggleRepository(repository)}>
                    <span className={styles.repoCardTop}>
                      <span className={isSelected ? styles.checkedBox : styles.checkbox}>{isSelected ? <Check aria-hidden="true" /> : null}</span>
                      <strong title={repository.fullName}>{repository.name}</strong>
                      <span className={`${styles.visibility} ${repository.isPrivate ? styles.private : styles.public}`}>
                        {repository.isPrivate ? <LockKeyhole aria-hidden="true" /> : <Globe aria-hidden="true" />}
                        {repository.isPrivate ? "Private" : "Public"}
                      </span>
                    </span>
                    <span className={styles.owner}>{repository.fullName}</span>
                    <span className={styles.description}>{repository.description || "No description provided."}</span>
                    <span className={styles.repoMeta}>
                      {repository.language ? <span><i style={{ backgroundColor: languageColors[repository.language] ?? "#8190a5" }} />{repository.language}</span> : null}
                      {repository.stars > 0 ? <span><Star aria-hidden="true" />{repository.stars}</span> : null}
                      {repository.isFork ? <span><GitFork aria-hidden="true" />Fork</span> : null}
                      <span><GitBranch aria-hidden="true" />{repository.defaultBranch}</span>
                      <time dateTime={repository.updatedAt}>{formatUpdatedAt(repository.updatedAt)}</time>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {repositoryQuery.hasNextPage ? (
            <button className={styles.loadMore} type="button" onClick={() => void repositoryQuery.fetchNextPage()} disabled={repositoryQuery.isFetchingNextPage}>
              {repositoryQuery.isFetchingNextPage ? <LoaderCircle className={styles.spinner} aria-hidden="true" /> : <Archive aria-hidden="true" />}
              {repositoryQuery.isFetchingNextPage ? "Loading more repositories…" : "Load more repositories"}
            </button>
          ) : null}
        </div>

        <footer className={styles.footer}>
          <span className={styles.footerSummary}>
            {selected.size ? <><strong>{selected.size}</strong> {selected.size === 1 ? "repository" : "repositories"} selected · {format === "zip" ? "ZIP archive" : "project folder"}</> : "Select repositories to import"}
          </span>
          <div className={styles.footerActions}>
            <button className={styles.cancelButton} type="button" onClick={onClose}>Cancel</button>
            <button className={styles.importButton} type="button" disabled={!selected.size} onClick={submitImport}>
              {format === "zip" ? <FileArchive aria-hidden="true" /> : <Folder aria-hidden="true" />}
              Import selected ({selected.size})
            </button>
          </div>
        </footer>
      </section>
    </div>,
    document.body,
  );
}
