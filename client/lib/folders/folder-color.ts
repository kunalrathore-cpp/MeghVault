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

export const folderColorOptions: readonly {
  value: FolderColor;
  label: string;
  front: string;
  back: string;
}[] = [
  { value: "blue", label: "Blue", front: "#3b82f6", back: "#1d4ed8" },
  { value: "violet", label: "Violet", front: "#a78bfa", back: "#7c3aed" },
  { value: "green", label: "Green", front: "#34d399", back: "#059669" },
  { value: "pink", label: "Pink", front: "#f472b6", back: "#db2777" },
  { value: "amber", label: "Amber", front: "#fbbf24", back: "#d97706" },
  { value: "indigo", label: "Indigo", front: "#818cf8", back: "#4f46e5" },
  { value: "orange", label: "Orange", front: "#fb923c", back: "#ea580c" },
  { value: "teal", label: "Teal", front: "#2dd4bf", back: "#0f766e" },
  { value: "rose", label: "Rose", front: "#fb7185", back: "#e11d48" },
  { value: "white", label: "White", front: "#e2e8f0", back: "#94a3b8" },
  { value: "cyan", label: "Cyan", front: "#22d3ee", back: "#0891b2" },
  { value: "lime", label: "Lime", front: "#a3e635", back: "#65a30d" },
  { value: "red", label: "Red", front: "#f87171", back: "#dc2626" },
  { value: "fuchsia", label: "Fuchsia", front: "#e879f9", back: "#c026d3" },
  { value: "slate", label: "Silver", front: "#cbd5e1", back: "#64748b" },
];

export const folderColorLabels: Record<FolderColor, string> = {
  blue: "Blue",
  violet: "Violet",
  green: "Green",
  pink: "Pink",
  amber: "Amber",
  indigo: "Indigo",
  orange: "Orange",
  teal: "Teal",
  rose: "Rose",
  white: "White",
  cyan: "Cyan",
  lime: "Lime",
  red: "Red",
  fuchsia: "Fuchsia",
  slate: "Silver",
};

/** Assigns a visually distinct palette value to newly created folders. */
export function assignRandomFolderColor(random = Math.random): FolderColor {
  const value = Math.min(Math.max(random(), 0), 0.9999999999);
  const index = Math.min(
    Math.floor(value * folderColorKeys.length),
    folderColorKeys.length - 1,
  );

  return folderColorKeys[index];
}

/** Gives legacy folders a deterministic palette color when no color was stored. */
export function stableFolderColor(id: string): FolderColor {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  }
  return folderColorKeys[hash % folderColorKeys.length];
}
