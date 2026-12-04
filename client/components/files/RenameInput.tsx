
import { useEffect, useRef } from "react";
import { splitFileName } from "@/lib/files/rename";
import styles from "./RenameInput.module.css";

export function RenameInput({ id, originalName, kind, value, onChange, maxLength = 255, disabled = false }: {
  id: string; originalName: string; kind: "file" | "folder";
  value: string; onChange: (name: string) => void; maxLength?: number; disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const extension = kind === "file" ? splitFileName(originalName).extension : "";
  const base = extension && value.endsWith(extension) ? value.slice(0, -extension.length) : value;
  useEffect(() => { input.current?.focus(); input.current?.select(); }, []);
  return <div className={styles.field}>
    <input ref={input} id={id} type="text" autoFocus autoComplete="off" spellCheck={false}
      maxLength={Math.max(1, maxLength - extension.length)} value={base} disabled={disabled} required
      aria-describedby={extension ? `${id}-extension` : undefined}
      onChange={(event) => onChange(event.target.value + extension)} />
    {extension ? <span id={`${id}-extension`} className={styles.extension} title="File extension is locked">{extension}</span> : null}
  </div>;
}
