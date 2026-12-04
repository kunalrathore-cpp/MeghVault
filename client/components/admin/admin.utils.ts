import { formatFileSize } from "@/components/files/file-format";
import type { ByteSize } from "@/components/files/files.types";

export function formatStorage(bytes: ByteSize) {
  return formatFileSize(bytes);
}

export function percentage(value: number, total: number) {
  return total > 0 ? Math.min(100, Math.max(0, value / total * 100)) : 0;
}
