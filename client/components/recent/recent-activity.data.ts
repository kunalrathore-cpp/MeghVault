import type { RecentActivityRecord } from "@/lib/api/activity";
import { formatFileSize } from "@/components/files/file-format";

export type ActivityPerson = { id: string; name: string; avatarUrl?: string };

export type ActivityFilter = "all" | RecentActivityRecord["action"];
export type ActivitySource = "meghvault" | "google-drive" | "google-photos" | "github" | "other";
export type TimeFilter = "all" | "today" | "yesterday";
export type ActivityGroup = { id: string; label: string; items: RecentActivityRecord[] };

export const sourceLabels: Record<ActivitySource, string> = {
  meghvault: "MeghVault", "google-drive": "Google Drive", "google-photos": "Google Photos", github: "GitHub", other: "Other",
};

export function activitySource(value: string | null | undefined): ActivitySource {
  return value === "meghvault" || value === "google-drive" || value === "google-photos" || value === "github" ? value : "other";
}

export function activityDescription(item: RecentActivityRecord) {
  const noun = item.resourceType === "directory" ? "folder" : "file";
  switch (item.action) {
    case "upload": return `You uploaded this ${noun}`;
    case "view": return `You opened this ${noun}`;
    case "download": return `You downloaded this ${noun}`;
    case "rename": return item.previousName ? `Renamed from “${item.previousName}”` : `You renamed this ${noun}`;
    case "share": return item.sharedWithEmail ? `Shared with ${item.sharedWithEmail}` : `You shared this ${noun}`;
    case "star": return `You starred this ${noun}`;
    case "restore": return `You restored this ${noun}`;
    case "trash": return `You moved this ${noun} to Trash`;
    case "import": return `You imported this ${noun}`;
    case "move": return `You moved this ${noun}`;
    case "color": return "You changed this folder’s color";
  }
}

export function activitySize(item: RecentActivityRecord) {
  return item.size == null ? "—" : formatFileSize(item.size);
}

export function timeBucket(date: Date, now: Date): "today" | "yesterday" {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return date.getTime() >= start ? "today" : "yesterday";
}

export function groupActivities(items: RecentActivityRecord[], now = new Date()): ActivityGroup[] {
  const today: RecentActivityRecord[] = [];
  const yesterday: RecentActivityRecord[] = [];
  for (const item of items) (timeBucket(new Date(item.createdAt), now) === "today" ? today : yesterday).push(item);
  return [
    { id: "today", label: "Today", items: today },
    { id: "yesterday", label: "Yesterday", items: yesterday },
  ].filter((group) => group.items.length);
}
