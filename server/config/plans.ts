/** Server-owned catalog. Per-account limits remain authoritative for enforcement. */
export const FREE_PLAN = {
  id: "free", name: "Free", priceInRupees: 0,
  // Defaults apply to newly created accounts; stored account allocations are preserved.
  storageInBytes: 500n * 1024n * 1024n, uploadInBytes: 314572800n, importInBytes: 1073741824n,
  features: [
    { id: "files", title: "Your personal drive", description: "Upload, download, preview and organize files and folders." },
    { id: "sharing", title: "File and folder sharing", description: "Share with registered users or use share links and their access controls." },
    { id: "imports", title: "Cloud imports", description: "Import from Google Drive, Google Photos and GitHub, subject to admin availability and your import allowance." },
    { id: "organization", title: "Workspace tools", description: "Star items, review recent activity, and restore items from Trash before permanent deletion." },
    { id: "appearance", title: "Personalized appearance", description: "Choose your display mode, accents, card style and glass intensity." },
    { id: "security", title: "Account security", description: "Email OTP and connected sign-in methods, active-session details and device sign-out controls." },
  ],
} as const;
