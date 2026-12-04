import type { FolderColor } from "@/lib/folders/folder-color";
import styles from "./ColorfulFolderIcon.module.css";

type ColorfulFolderIconProps = {
  color?: FolderColor;
  size?: number;
  className?: string;
};

/** A shared dual-tone folder tile for folder items across the workspace. */
export function ColorfulFolderIcon({ color = "blue", size = 48, className }: ColorfulFolderIconProps) {
  return (
    <span
      aria-hidden="true"
      className={[styles.tile, styles[color], className].filter(Boolean).join(" ")}
      style={{ width: size, height: size }}
    >
      <svg width={Math.round(size * 0.76)} height={Math.round(size * 0.76)} style={{ width: Math.round(size * 0.76), height: Math.round(size * 0.76) }} viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M6 13C6 10.7909 7.79086 9 10 9h8.5858c1.0608 0 2.0782.42143 2.8284 1.1716l3.4142 3.4142c.7502.7502 1.7676 1.1716 2.8285 1.1716H38c2.2091 0 4 1.7908 4 4V35c0 2.2091-1.7909 4-4 4H10c-2.20914 0-4-1.7909-4-4V13Z" fill="var(--folder-back)" />
        <path d="M6 18c0-2.2091 1.79086-4 4-4h28c2.2091 0 4 1.7909 4 4v17c0 2.2091-1.7909 4-4 4H10c-2.20914 0-4-1.7909-4-4V18Z" fill="var(--folder-front)" />
        <path d="M7 19c0-2.2091 1.79086-4 4-4h26c2.2091 0 4 1.7909 4 4v1.5H7V19Z" fill="#fff" fillOpacity=".24" />
      </svg>
    </span>
  );
}
