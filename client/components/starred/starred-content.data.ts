import type { FileSource, FolderSource, VaultFile, VaultFolder } from "@/components/files/files.types";
import { folderColorKeys } from "@/lib/folders/folder-color";
import type { StarredItemsResponse } from "@/lib/api/files";

export type StarredFile = VaultFile & { starredAt: string };
export type StarredFolder = VaultFolder & { starredAt: string };
export type StarredItems = { files: StarredFile[]; folders: StarredFolder[] };

function fileSource(source: StarredItemsResponse["files"][number]["source"]): FileSource {
  return source ?? "meghvault";
}

function folderSource(source: StarredItemsResponse["directories"][number]["source"]): FolderSource {
  return source && source !== "google-photos" ? source : "meghvault";
}

function stableFolderColor(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) >>> 0;
  return folderColorKeys[hash % folderColorKeys.length];
}

function dateValue(...values: (string | undefined)[]) {
  return values.find((value) => value && Number.isFinite(Date.parse(value))) ?? "";
}

export function mapStarredItems(payload: StarredItemsResponse): StarredItems {
  return {
    files: payload.files.map((file) => ({
      id: file.id,
      kind: "file",
      parentId: file.parentDirId ?? null,
      name: file.name,
      source: fileSource(file.source),
      modifiedAt: dateValue(file.updatedAt, file.createdAt),
      sizeBytes: file.size ?? undefined,
      starredAt: dateValue(file.starredAt, file.createdAt),
    })),
    folders: payload.directories.map((folder) => ({
      id: folder.id,
      kind: "folder",
      parentId: folder.parentDirId ?? null,
      name: folder.name,
      source: folderSource(folder.source),
      color: folder.color ?? stableFolderColor(folder.id),
      itemCount: folder.itemCount,
      sizeBytes: folder.size ?? undefined,
      modifiedAt: dateValue(folder.updatedAt, folder.createdAt),
      starredAt: dateValue(folder.starredAt, folder.createdAt),
    })),
  };
}
