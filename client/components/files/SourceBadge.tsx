import { Icon } from "@iconify/react";
import driveLogo from "@iconify-icons/logos/google-drive-2020";
import photosLogo from "@iconify-icons/logos/google-photos-2020";
import githubLogo from "@iconify-icons/logos/github-icon";
import instagramLogo from "@iconify-icons/logos/instagram-icon";
import type { FileSource } from "./files.types";
import styles from "./MyFiles.module.css";

export const sourceLabels: Record<FileSource, string> = {
  meghvault: "MeghVault", "google-drive": "Google Drive", "google-photos": "Google Photos", github: "GitHub", instagram: "Instagram",
};
const providerLogos = { "google-drive": driveLogo, "google-photos": photosLogo, github: githubLogo, instagram: instagramLogo };

export function SourceBadge({ source, compact = false }: { source: FileSource; compact?: boolean }) {
  return (
    <span className={`${styles.sourceBadge} ${compact ? styles.compactSource : ""}`} title={sourceLabels[source]}>
      {source === "meghvault" ? <img src="/icons/meghvault-logo.svg" alt={compact ? "MeghVault" : ""} width={22} height={22} />
        : <Icon icon={providerLogos[source]} data-provider-logo={source === "github" ? "github" : undefined} aria-hidden={!compact} aria-label={compact ? sourceLabels[source] : undefined} />}
      {!compact ? <span>{sourceLabels[source]}</span> : null}
    </span>
  );
}
