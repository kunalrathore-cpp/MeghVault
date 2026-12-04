import { useEffect, useRef, type ReactNode } from "react";
import { CloudOff } from "lucide-react";
import styles from "./RouteStatus.module.css";

/** Eagerly loaded with the router, so a failed workspace bundle cannot hide it. */
export function RouteStatus({ title, description, children, offline = false, busy = false }: {
  title: string;
  description: string;
  children: ReactNode;
  offline?: boolean;
  busy?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} | MeghVault`;
    heading.current?.focus();
  }, [title]);

  return (
    <main className={styles.page}>
      <header className={styles.brand}>
        <img src="/icons/meghvault-logo.svg" width="34" height="34" alt="" />
        <span>MeghVault</span>
      </header>
      <section className={styles.card} aria-labelledby="route-status-title" aria-busy={busy}>
        <div className={styles.art} aria-hidden="true"><CloudOff size={40} strokeWidth={1.5} /></div>
        <p className={styles.eyebrow}>{offline ? "Connection interrupted" : "MeghVault workspace"}</p>
        <h1 id="route-status-title" ref={heading} tabIndex={-1}>{title}</h1>
        <p className={styles.description}>{description}</p>
        <div className={styles.actions}>{children}</div>
        <p className={styles.note} role="status" aria-live="polite">
          {busy ? "Checking the connection…" : "You can keep this tab open and try again later."}
        </p>
      </section>
      <footer className={styles.footer}>MeghVault · Secure cloud storage</footer>
    </main>
  );
}
