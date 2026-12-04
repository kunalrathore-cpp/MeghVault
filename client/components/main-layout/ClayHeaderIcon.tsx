import { useId } from "react";

export type ClayHeaderIconKind = "folder" | "share" | "recent" | "starred" | "trash" | "admin" | "settings";

const clayPalette: Record<ClayHeaderIconKind, readonly [string, string, string, string]> = {
  folder: ["#fff0b0", "#ffc64d", "#eb8d20", "#9d4d12"],
  share: ["#c6ffe9", "#50d8a5", "#17a878", "#0a6549"],
  recent: ["#e1d8ff", "#a78bfa", "#7655db", "#4b319d"],
  starred: ["#fff1b5", "#ffcf4a", "#ec9b1b", "#a85c10"],
  trash: ["#ffd3d5", "#fb7883", "#e44759", "#a71e35"],
  admin: ["#e1f2ff", "#81c8ff", "#478de7", "#2454a3"],
  settings: ["#ffffff", "#dfe5ee", "#aeb9ca", "#46556e"],
};

/** Filled, softly shaded header art that replaces the page's thin outline glyph. */
export function ClayHeaderIcon({ kind }: { kind: ClayHeaderIconKind }) {
  const id = `clay-${kind}-${useId().replaceAll(":", "")}`;
  const [light, middle, dark, deep] = clayPalette[kind];
  const face = `url(#${id}-face)`;
  const side = `url(#${id}-side)`;

  return (
    <svg aria-hidden="true" data-clay-header-art={kind} focusable="false" viewBox="0 0 48 48" width="42" height="42" style={{ overflow: "visible", filter: "drop-shadow(0 2px 2px rgba(7, 20, 45, .28))", "--clay-icon-light": light, "--clay-icon-middle": middle, "--clay-icon-dark": dark, "--clay-icon-deep": deep } as React.CSSProperties}>
      <defs>
        <linearGradient id={`${id}-face`} x1="10" y1="7" x2="36" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--clay-icon-light)" />
          <stop offset=".52" stopColor="var(--clay-icon-middle)" />
          <stop offset="1" stopColor="var(--clay-icon-dark)" />
        </linearGradient>
        <linearGradient id={`${id}-side`} x1="15" y1="23" x2="31" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--clay-icon-dark)" />
          <stop offset="1" stopColor="var(--clay-icon-deep)" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="14" y1="9" x2="33" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity=".72" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}-shadow`} x="-20%" y="-15%" width="140%" height="145%">
          <feDropShadow dx="0" dy="2" stdDeviation="1.4" floodColor="var(--clay-icon-deep)" floodOpacity=".42" />
        </filter>
      </defs>

      <g filter={`url(#${id}-shadow)`}>
        {kind === "folder" ? <>
          <path d="M5.5 15a4.5 4.5 0 0 1 4.5-4.5h8.2c1.2 0 2.3.48 3.15 1.33l3.15 3.17h13A4.5 4.5 0 0 1 42 19.5v14a4.5 4.5 0 0 1-4.5 4.5h-28A4.5 4.5 0 0 1 5 33.5V15Z" fill={side} transform="translate(0 1.5)" />
          <path d="M5.5 14.5A4.5 4.5 0 0 1 10 10h8.2c1.2 0 2.3.48 3.15 1.33l3.15 3.17h13A4.5 4.5 0 0 1 42 19v14a4.5 4.5 0 0 1-4.5 4.5h-28A4.5 4.5 0 0 1 5 33V14.5Z" fill={face} />
          <path d="M5.5 20.5A4.5 4.5 0 0 1 10 16h27.5a4.5 4.5 0 0 1 4.5 4.5V33a4.5 4.5 0 0 1-4.5 4.5h-28A4.5 4.5 0 0 1 5 33V20.5Z" fill={face} />
          <path d="M9 19h27c1.7 0 3 .55 4 1.6" fill="none" stroke={`url(#${id}-shine)`} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M7 22h34v2H7z" fill="#fff" fillOpacity=".15" />
        </> : null}

        {kind === "share" ? <>
          <path d="m15 23 17-10M15 25l17 10" fill="none" stroke={side} strokeWidth="6" strokeLinecap="round" />
          <path d="m15 21.5 17-10M15 23.5l17 10" fill="none" stroke={face} strokeWidth="5" strokeLinecap="round" />
          <circle cx="12" cy="23" r="7.3" fill={side} transform="translate(0 1.5)" />
          <circle cx="36" cy="9.5" r="7.3" fill={side} transform="translate(0 1.5)" />
          <circle cx="36" cy="36.5" r="7.3" fill={side} transform="translate(0 1.5)" />
          <circle cx="12" cy="22" r="7.3" fill={face} />
          <circle cx="36" cy="8" r="7.3" fill={face} />
          <circle cx="36" cy="35" r="7.3" fill={face} />
          <circle cx="10" cy="19.5" r="2.2" fill="#fff" fillOpacity=".48" />
          <circle cx="34" cy="5.5" r="2.2" fill="#fff" fillOpacity=".48" />
        </> : null}

        {kind === "recent" ? <>
          <circle cx="24" cy="25" r="18" fill={side} />
          <circle cx="24" cy="22.5" r="18" fill={face} />
          <ellipse cx="18" cy="12" rx="8" ry="4" fill={`url(#${id}-shine)`} transform="rotate(-28 18 12)" />
          <path d="M24 12v11l8 5" fill="none" stroke="var(--clay-icon-deep)" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M24 11v11l8 5" fill="none" stroke="#fff" strokeOpacity=".92" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="22" r="2.4" fill="#fff" />
        </> : null}

        {kind === "starred" ? <>
          <path d="m24 5 5.7 11.5L42.4 18.4l-9.2 8.95 2.17 12.64L24 34.02 12.63 40l2.17-12.64-9.2-8.96 12.72-1.85L24 5Z" fill={side} transform="translate(0 2)" />
          <path d="m24 4 5.7 11.5L42.4 17.4l-9.2 8.95 2.17 12.64L24 33.02 12.63 39l2.17-12.64-9.2-8.96 12.72-1.85L24 4Z" fill={face} />
          <path d="m24 8 4.4 8.9 9.8 1.42-7.1 6.92 1.68 9.77L24 32.4l-8.78 4.62 1.68-9.77-7.1-6.92 9.8-1.42L24 8Z" fill="#fff" fillOpacity=".12" />
          <path d="m18 17 2.2-4.5" stroke="#fff" strokeOpacity=".6" strokeWidth="2.2" strokeLinecap="round" />
        </> : null}

        {kind === "trash" ? <>
          <path d="M12 15h24l-1.8 23.2a3.5 3.5 0 0 1-3.5 3.2H17.3a3.5 3.5 0 0 1-3.5-3.2L12 15Z" fill={side} transform="translate(0 1)" />
          <path d="M12 14h24l-1.8 23.2a3.5 3.5 0 0 1-3.5 3.2H17.3a3.5 3.5 0 0 1-3.5-3.2L12 14Z" fill={face} />
          <path d="M9 11.5A2.5 2.5 0 0 1 11.5 9h25a2.5 2.5 0 0 1 0 5h-25A2.5 2.5 0 0 1 9 11.5ZM18 7a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v2h-4V8h-4v1h-4V7Z" fill={side} />
          <path d="M10 9.5A2.5 2.5 0 0 1 12.5 7h23a2.5 2.5 0 0 1 0 5h-23A2.5 2.5 0 0 1 10 9.5ZM18 6a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v1h-4V6h-4v1h-4V6Z" fill={face} />
          <rect x="19" y="19" width="3" height="16" rx="1.5" fill="#fff" fillOpacity=".72" />
          <rect x="27" y="19" width="3" height="16" rx="1.5" fill="var(--clay-icon-deep)" fillOpacity=".32" />
        </> : null}

        {kind === "admin" ? <>
          <path d="M24 4 41 10v11c0 11.1-7.2 18.2-17 23C14.2 39.2 7 32.1 7 21V10l17-6Z" fill={side} transform="translate(0 1.5)" />
          <path d="M24 3 41 9v11c0 11.1-7.2 18.2-17 23C14.2 38.2 7 31.1 7 20V9l17-6Z" fill={face} />
          <path d="M24 8 36 12.3v7.5c0 8.2-4.7 13.8-12 18-7.3-4.2-12-9.8-12-18v-7.5L24 8Z" fill={side} fillOpacity=".43" />
          <path d="m17.5 23.5 4.4 4.4 9-10" fill="none" stroke="#fff" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m17.5 22.5 4.4 4.4 9-10" fill="none" stroke="#fff" strokeOpacity=".72" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </> : null}

        {kind === "settings" ? <>
          <g fill={side} transform="translate(0 1.5)">
            <rect x="21" y="3" width="6" height="15" rx="2.5" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(45 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(90 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(135 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(180 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(225 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(270 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(315 24 24)" />
            <circle cx="24" cy="24" r="15" />
          </g>
          <g fill={face}>
            <rect x="21" y="3" width="6" height="15" rx="2.5" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(45 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(90 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(135 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(180 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(225 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(270 24 24)" />
            <rect x="21" y="3" width="6" height="15" rx="2.5" transform="rotate(315 24 24)" />
            <circle cx="24" cy="24" r="15" />
          </g>
          <circle cx="24" cy="24" r="7.2" fill="var(--clay-icon-deep)" fillOpacity=".78" />
          <circle cx="24" cy="23.3" r="4.4" fill="#fff" fillOpacity=".72" />
        </> : null}
      </g>
    </svg>
  );
}
