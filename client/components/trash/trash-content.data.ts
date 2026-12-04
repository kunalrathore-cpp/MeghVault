import type { ByteSize, FileSource } from "@/components/files/files.types";
import type { TrashItemResponse, TrashItemsResponse } from "@/lib/api/files";
import { stableFolderColor, type FolderColor } from "@/lib/folders/folder-color";

export type TrashCategory = "all" | "documents" | "images" | "videos" | "folders" | "code";
export type TrashItemKind = "file" | "folder";
export type TrashItem = {
  id: string;
  name: string;
  kind: TrashItemKind;
  category: Exclude<TrashCategory, "all">;
  typeLabel: string;
  source: FileSource;
  folderColor?: FolderColor;
  originalLocation: string;
  deletedAt: string;
  sizeBytes?: ByteSize;
};

const imageExtensions = new Set(["apng", "avif", "bmp", "gif", "heic", "heif", "jpeg", "jpg", "png", "svg", "tif", "tiff", "webp"]);
const videoExtensions = new Set(["3gp", "avi", "m4v", "mkv", "mov", "mp4", "mpeg", "mpg", "webm", "wmv"]);
const codeExtensions = new Set(["c", "cc", "cpp", "cs", "css", "go", "h", "hpp", "html", "java", "js", "jsx", "json", "md", "php", "py", "rb", "rs", "sh", "sql", "ts", "tsx", "xml", "yaml", "yml"]);
const documentExtensions = new Set(["csv", "doc", "docx", "odt", "pdf", "ppt", "pptx", "rtf", "txt", "xls", "xlsx"]);

function getExtension(item: TrashItemResponse) {
  const fromName = item.name.split(".").at(-1)?.toLowerCase();
  return (item.extension || (fromName && fromName !== item.name.toLowerCase() ? fromName : "")).replace(/^\./, "").toLowerCase();
}

function getCategory(item: TrashItemResponse): Exclude<TrashCategory, "all"> {
  if (item.isDirectory || item.type === "directory") return "folders";
  const extension = getExtension(item);
  if (imageExtensions.has(extension)) return "images";
  if (videoExtensions.has(extension)) return "videos";
  if (codeExtensions.has(extension)) return "code";
  if (documentExtensions.has(extension)) return "documents";
  return "documents";
}

function validDate(...values: (string | null | undefined)[]) {
  return values.find((value): value is string => Boolean(value && Number.isFinite(Date.parse(value)))) ?? "";
}

function mapItem(item: TrashItemResponse): TrashItem {
  const isFolder = item.isDirectory || item.type === "directory";
  const extension = getExtension(item);
  return {
    id: item.id,
    name: item.name,
    kind: isFolder ? "folder" : "file",
    category: getCategory(item),
    typeLabel: isFolder ? "Folder" : extension ? extension.toUpperCase() : "File",
    source: item.source ?? "meghvault",
    folderColor: isFolder ? item.color ?? stableFolderColor(item.id) : undefined,
    originalLocation: item.originalLocation?.trim() || "My Drive",
    deletedAt: validDate(item.trashedAt, item.updatedAt, item.createdAt),
    sizeBytes: item.size ?? undefined,
  };
}

export function mapTrashItems(payload: TrashItemsResponse): TrashItem[] {
  return [...payload.directories, ...payload.files].map(mapItem);
}

export function trashItemKey(item: Pick<TrashItem, "id" | "kind">) {
  return `${item.kind}:${item.id}`;
}
