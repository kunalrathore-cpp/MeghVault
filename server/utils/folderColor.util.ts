export const folderColorKeys = [
  "blue",
  "violet",
  "green",
  "pink",
  "amber",
  "indigo",
  "orange",
  "teal",
  "rose",
  "white",
  "cyan",
  "lime",
  "red",
  "fuchsia",
  "slate",
] as const;

export type FolderColor = (typeof folderColorKeys)[number];

export function parseFolderColor(value: unknown): FolderColor | null {
  return typeof value === "string" && (folderColorKeys as readonly string[]).includes(value)
    ? (value as FolderColor)
    : null;
}

export function assignRandomFolderColor(random = Math.random): FolderColor {
  const value = Math.min(Math.max(random(), 0), 0.9999999999);
  const index = Math.min(
    Math.floor(value * folderColorKeys.length),
    folderColorKeys.length - 1,
  );
  return folderColorKeys[index];
}
