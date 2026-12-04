/** Shared query keys for the file workspace and its dialogs. */
export const fileQueryKeys = {
  accessUrl: { item: (id: string | undefined) => ["files", "access-url", id] as const },
  directory: {
    all: ["directory"] as const,
    listing: (directoryId: string | null) => ["directory", directoryId] as const,
  },
  starredIds: ["files", "starred-ids"] as const,
  starredItems: ["files", "starred-items"] as const,
  trashItems: ["files", "trash-items"] as const,
  details: {
    all: ["files", "details"] as const,
    item: (itemId: string | undefined) => ["files", "details", itemId] as const,
  },
  share: {
    all: ["files", "share"] as const,
    item: (itemId: string | undefined) => ["files", "share", itemId] as const,
  },
  shareUsers: {
    all: ["files", "share-users"] as const,
    forItem: (itemId: string | undefined) => ["files", "share-users", itemId] as const,
    search: (itemId: string | undefined, query: string) => ["files", "share-users", itemId, query] as const,
  },
  moveFolders: {
    all: ["files", "move-folders"] as const,
    excluding: (folderIds: readonly string[]) => ["files", "move-folders", [...folderIds].sort().join(",")] as const,
  },
} as const;

export const sharedQueryKeys = {
  all: ["shared"] as const,
  withMe: ["shared", "with-me"] as const,
  directories: ["shared", "directory"] as const,
  directory: (directoryId: string, accessScope: string) => ["shared", "directory", directoryId, accessScope] as const,
} as const;

export const recentQueryKeys = {
  all: ["recent"] as const,
  activity: ["recent", "activity"] as const,
} as const;

export const currentUserQueryKeys = {
  subscription: (userId: string) => ["account", "subscription", userId] as const,
  preferences: (userId: string) => ["account", "preferences", userId] as const,
  sessions: (userId: string) => ["account", "sessions", userId] as const,
  profile: ["account", "current-user"] as const,
} as const;

export const homeQueryKeys = {
  summary: ["home", "summary"] as const,
} as const;

export const adminQueryKeys = {
  r2Storage: ["admin", "r2-storage"] as const,
  stats: ["admin", "stats"] as const,
  users: ["admin", "users"] as const,
  userPage: (params: { page: number; limit: number; role: string; status: string; search: string }) =>
    ["admin", "users", params.page, params.limit, params.role, params.status, params.search] as const,
  user: (userId: string) => ["admin", "user", userId] as const,
  storage: {
    forUser: (userId: string) => ["admin", "user-storage", userId] as const,
    directory: (userId: string, directoryId: string) => ["admin", "user-storage", userId, directoryId] as const,
  },
} as const;
