import styles from "./PreviewSkeleton.module.css";
export function PreviewSkeleton({ label = "Loading preview…", variant = "document" }: { label?: string; variant?: "document" | "code" | "media" }) {
  return <div className={styles.skeleton} role="status" aria-live="polite">
    <span className={styles.caption}>{label}</span>
    <div className={`${styles.sheet} ${variant === "document" ? "" : styles[variant]}`} aria-hidden="true">
      <span className={styles.heading}/>
      <span className={styles.line}/><span className={styles.line}/><span className={styles.short}/>
      <span className={styles.space}/>
      <span className={styles.line}/><span className={styles.line}/><span className={styles.line}/><span className={styles.short}/>
    </div>
  </div>;
}
