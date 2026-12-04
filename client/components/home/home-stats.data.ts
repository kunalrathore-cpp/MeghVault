import { formatStoragePercentage, storagePercentage, type StorageSummary } from "@/lib/storage";
import { formatFileSize } from "@/components/files/file-format";
import { Activity, FileText, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type HomeStatTone = "blue" | "cyan" | "violet" | "pink" | "orange";

export type HomeStatVisual =
  | { type: "none" }
  | { type: "bars"; heights: readonly number[] }
  | { type: "ring"; percentage: number };

export type HomeStatItem = {
  id: string;
  label: string;
  value: string;
  helperText: string;
  icon: LucideIcon;
  tone: HomeStatTone;
  visualTone?: HomeStatTone;
  trend?: { value: string; label: string };
  visual: HomeStatVisual;
};

type HomeDashboardStatsInput = {
  fileCount: number | null;
  sharedFileCount: number | null;
  recentActivityCount: number | null;
  loading: boolean;
  storage?: StorageSummary;
};

function valueLabel(value: number | null) {
  return value === null ? "—" : String(value);
}

function helperText(value: number | null, loading: boolean, availableText: string) {
  if (value !== null) return availableText;
  return loading ? "Loading…" : "Unavailable";
}

export function createHomeDashboardStats({
  fileCount,
  sharedFileCount,
  recentActivityCount,
  loading,
  storage,
}: HomeDashboardStatsInput): HomeStatItem[] {
  return [
    {
      id: "root-files",
      label: "Files in My Drive",
      value: valueLabel(fileCount),
      helperText: helperText(fileCount, loading, "Root folder only"),
      icon: FileText,
      tone: "blue",
      visual: { type: "none" },
    },
    {
      id: "shared-files",
      label: "Shared with me",
      value: valueLabel(sharedFileCount),
      helperText: helperText(sharedFileCount, loading, "Files shared with you"),
      icon: UserRound,
      tone: "cyan",
      visual: { type: "none" },
    },
    {
      id: "storage-used", label: "Storage used",
      value: storage ? formatFileSize(storage.usedInBytes) : "—",
      helperText: storage
        ? `${formatStoragePercentage(storagePercentage(storage))} of ${formatFileSize(storage.maximumInBytes)} used`
        : "Loading…",
      icon: FileText, tone: "blue", visual: { type: "ring", percentage: storagePercentage(storage) },
    },
    {
      id: "recent-activity",
      label: "Recent activity",
      value: valueLabel(recentActivityCount),
      helperText: helperText(recentActivityCount, loading, "In the last 24 hours"),
      icon: Activity,
      tone: "violet",
      visual: { type: "none" },
    },
  ];
}

