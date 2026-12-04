import type { FolderColor } from "@/lib/folders/folder-color";

export type ListingView = "grid" | "list";
export type ByteSize = number | string;
export type FileSource = "meghvault" | "google-drive" | "google-photos" | "github" | "instagram";
export type FolderSource = Exclude<FileSource, "google-photos">;
type DirectoryEntry = {
  id: string;
  name: string;
  parentId: string | null;
  source: FileSource;
  modifiedAt: string;
};
export type VaultFolder = DirectoryEntry & { kind: "folder"; source: FolderSource; color: FolderColor; itemCount?: number; sizeBytes?: ByteSize };
export type VaultFile = DirectoryEntry & { kind: "file"; source: FileSource; sizeBytes?: ByteSize; lastActivityAt?: string };
export type DirectoryItem = VaultFolder | VaultFile;
export type ImportProvider = Exclude<FileSource, "meghvault" | "instagram">;
export type FileAction =
  | "preview"
  | "share"
  | "download"
  | "star"
  | "color"
  | "rename"
  | "move"
  | "details"
  | "trash";

/** Mutations are supplied by the API integration rather than simulated in the UI. */
export type FilesActions = {
  onUpload?: (files: FileList) => void;
  onImport?: (provider: ImportProvider) => void;
  onFileAction?: (action: FileAction, file: VaultFile) => void;
};
