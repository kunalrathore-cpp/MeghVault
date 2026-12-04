import assert from "node:assert/strict";
import { test } from "node:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { invalidateFileState, reconcileFileStateAfterInterruption } from "../../../../lib/files/invalidate-file-state";

test("star and metadata changes preserve account quota while content changes refresh it", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const profile = ["account", "current-user"];
  const stars = ["files", "starred-ids"];
  const directory = ["directory", "nested"];
  const home = ["home", "summary"];
  const recent = ["recent", "activity"];
  const stats = ["admin", "stats"];
  const keys = [profile, stars, directory, home, recent, stats];
  const reset = () => keys.forEach((key) => client.setQueryData(key, "cached"));
  try {
    reset();
    await invalidateFileState(client, [], "star");
    for (const key of [stars, home, recent]) assert.equal(client.getQueryState(key)?.isInvalidated, true);
    for (const key of [profile, directory, stats]) assert.equal(client.getQueryState(key)?.isInvalidated, false);
    reset();
    await invalidateFileState(client, [], "metadata");
    assert.equal(client.getQueryState(directory)?.isInvalidated, true);
    assert.equal(client.getQueryState(profile)?.isInvalidated, false);
    assert.equal(client.getQueryState(stats)?.isInvalidated, false);
    reset();
    await invalidateFileState(client);
    assert.equal(client.getQueryState(profile)?.isInvalidated, true);
    reset();
    await invalidateFileState(client, [], "activity");
    for (const key of [home, recent]) assert.equal(client.getQueryState(key)?.isInvalidated, true);
    for (const key of [profile, directory, stats, stars]) assert.equal(client.getQueryState(key)?.isInvalidated, false);
  } finally { client.clear(); }
});

test("file operations refresh active views and mark other affected pages stale without fetching them", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const keys = [
    ["directory", null], ["directory", "nested"], ["files", "starred-ids"],
    ["files", "starred-items"], ["files", "trash-items"], ["files", "details", "file"],
    ["files", "move-folders", ""], ["files", "share", "file"], ["files", "share-users", "file", ""],
    ["shared", "with-me"], ["shared", "directory", "folder", "scope"], ["home", "summary"],
    ["recent", "activity"], ["account", "current-user"], ["admin", "user-storage", "owner"], ["admin", "stats"],
  ];
  const preserved = [["files", "access-url", "file"], ["google-drive", "connection"]];
  for (const key of [...keys, ...preserved]) client.setQueryData(key, { before: true });
  let fetches = 0;
  const observer = new QueryObserver(client, {
    queryKey: keys[0], staleTime: Infinity,
    queryFn: async () => { fetches++; return { before: false }; },
  });
  const unsubscribe = observer.subscribe(() => {});
  try {
    await invalidateFileState(client, [keys[0]]);
    assert.equal(fetches, 1, "overlapping prefixes must not refetch twice");
    assert.deepEqual(client.getQueryData(keys[0]), { before: false });
    for (const key of keys.slice(1)) assert.equal(client.getQueryState(key)?.isInvalidated, true, String(key));
    for (const key of preserved) assert.equal(client.getQueryState(key)?.isInvalidated, false, String(key));
  } finally { unsubscribe(); client.clear(); }
});

test("interrupted uploads reconcile after server rollback and coalesce repeated cancellations", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const key = ["directory", null];
  client.setQueryData(key, "before");
  reconcileFileStateAfterInterruption(client);
  context.mock.timers.tick(500);
  reconcileFileStateAfterInterruption(client);
  context.mock.timers.tick(500);
  assert.equal(client.getQueryState(key)?.isInvalidated, false, "first reconciliation was superseded");
  context.mock.timers.tick(500);
  assert.equal(client.getQueryState(key)?.isInvalidated, true);
  client.setQueryData(key, "rollback still in progress");
  context.mock.timers.tick(44_000);
  assert.equal(client.getQueryState(key)?.isInvalidated, true, "later rollback must be reconciled");
  client.setQueryData(key, "settled");
  context.mock.timers.tick(60_000);
  assert.equal(client.getQueryState(key)?.isInvalidated, false, "reconciliation must stop");
  client.clear();
});
