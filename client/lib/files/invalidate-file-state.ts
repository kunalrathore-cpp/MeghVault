import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { adminQueryKeys, currentUserQueryKeys, fileQueryKeys, homeQueryKeys, recentQueryKeys, sharedQueryKeys } from "@/lib/query-keys";

const affectedQueries: readonly QueryKey[] = [
  fileQueryKeys.directory.all, fileQueryKeys.starredIds, fileQueryKeys.starredItems,
  fileQueryKeys.trashItems, fileQueryKeys.details.all, fileQueryKeys.moveFolders.all,
  fileQueryKeys.share.all, fileQueryKeys.shareUsers.all, sharedQueryKeys.all, homeQueryKeys.summary,
  recentQueryKeys.all, currentUserQueryKeys.profile, ["admin", "user-storage"], adminQueryKeys.stats,
];

export type FileChange = "content" | "metadata" | "star" | "activity";
const activityQueries = [homeQueryKeys.summary, recentQueryKeys.all];
const starQueries = [fileQueryKeys.starredIds, fileQueryKeys.starredItems, ...activityQueries];
const metadataQueries = affectedQueries.filter((key) =>
  key !== currentUserQueryKeys.profile && key !== adminQueryKeys.stats,
);

export function invalidateFileState(client: QueryClient, extra: readonly QueryKey[] = [], change: FileChange = "content") {
  const affected = change === "activity" ? activityQueries : change === "star" ? starQueries : change === "metadata" ? metadataQueries : affectedQueries;
  const prefixes: QueryKey[] = [];
  for (const key of [...affected, ...extra]) {
    if (!prefixes.some((prefix) => prefix.length <= key.length && prefix.every((part, index) => JSON.stringify(part) === JSON.stringify(key[index])))) prefixes.push(key);
  }
  // Inactive pages are marked stale; only mounted views perform network requests.
  // Signed media URLs and provider-connection queries are deliberately unaffected.
  return Promise.all(prefixes.map((queryKey) => client.invalidateQueries({ queryKey, refetchType: "active" })));
}

const pending = new WeakMap<QueryClient, ReturnType<typeof setTimeout>[]>();

/** A disconnected import may still be rolling back server-side after fetch aborts. */
export function reconcileFileStateAfterInterruption(client: QueryClient) {
  for (const timer of pending.get(client) ?? []) clearTimeout(timer);
  const timers = [1_000, 5_000, 15_000, 45_000].map((delay, index, delays) => setTimeout(() => {
    void invalidateFileState(client);
    if (index === delays.length - 1) pending.delete(client);
  }, delay));
  pending.set(client, timers);
}
