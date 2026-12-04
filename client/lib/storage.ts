import { z } from "zod";

const bytes = z.string().regex(/^\d+$/);
export const storageSummarySchema = z.object({
  ownerId: z.string(), maximumInBytes: bytes, usedInBytes: bytes, availableInBytes: bytes,
  reservedInBytes: bytes, availableForUploadInBytes: bytes,
});
export type StorageSummary = z.infer<typeof storageSummarySchema>;

export function storagePercentage(storage: StorageSummary | undefined): number {
  if (!storage) return 0;
  const maximum = BigInt(storage.maximumInBytes);
  if (maximum === BigInt(0)) return 100;
  const percent = BigInt(storage.usedInBytes) * BigInt(10000) / maximum;
  return Number(percent > BigInt(10000) ? BigInt(10000) : percent) / 100;
}

export function formatStoragePercentage(percent: number): string {
  if (!Number.isFinite(percent) || percent <= 0) return "0%";
  if (percent < 1) return "<1%";
  return `${Math.min(100, Math.round(percent))}%`;
}

export function validateStorageSize(file: Pick<File, "name" | "size">, storage: StorageSummary | undefined): void {
  if (!storage) throw new Error("Your storage information is still loading. Please try again.");
  const available = BigInt(storage.availableForUploadInBytes);
  if (available <= BigInt(0) || !Number.isSafeInteger(file.size) || file.size < 0 || BigInt(file.size) > available) {
    throw new Error(`“${file.name}”: Not enough available storage. Free up space and try again.`);
  }
}
