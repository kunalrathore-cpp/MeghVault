import { formatFileSize } from "../components/files/file-format";

/** FileList is live; snapshot it before any asynchronous preflight can yield. */
export function snapshotFiles(files: FileList | readonly File[]): File[] {
  return Array.from(files);
}

/** Account policy comes from the authenticated profile; there is no client fallback limit. */
export function validateUploadSize(file: Pick<File, "name" | "size">, maxUploadSize: string | undefined): void {
  if (!maxUploadSize || !/^\d+$/.test(maxUploadSize)) {
    throw new Error("Your upload limit is still loading. Please try again.");
  }
  const limit = BigInt(maxUploadSize);
  if (!Number.isSafeInteger(file.size) || file.size < 0 || BigInt(file.size) > limit) {
    throw new Error(`“${file.name}”: Maximum file size is ${formatFileSize(maxUploadSize)}.`);
  }
}
