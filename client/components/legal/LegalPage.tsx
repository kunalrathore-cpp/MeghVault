import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { MeghVaultLogo } from "@/components/brand/MeghVaultLogo";
import styles from "./LegalPage.module.css";

export type LegalDocument = {
  title: string;
  description: string;
  summary: string;
  sections: readonly { id: string; title: string; content: ReactNode }[];
};

export function LegalPage({ document, active }: { document: LegalDocument; active: "terms" | "privacy" }) {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#legal-content">Skip to policy</a>
      <header className={styles.header}>
        <Link to="/auth" aria-label="MeghVault sign in"><MeghVaultLogo /></Link>
        <nav aria-label="Legal pages">
          <Link to="/terms" aria-current={active === "terms" ? "page" : undefined}>Terms of Service</Link>
          <Link to="/privacy" aria-current={active === "privacy" ? "page" : undefined}>Privacy Policy</Link>
        </nav>
      </header>
      <main id="legal-content" className={styles.main}>
        <div className={styles.hero} data-radius-surface="card">
          <span className={styles.eyebrow}>MeghVault · Legal</span>
          <h1>{document.title}</h1>
          <p>{document.description}</p>
          <span className={styles.updated}>Last updated <time dateTime="2026-12-02">2 December 2026</time></span>
        </div>
        <div className={styles.layout}>
          <aside className={styles.contents}>
            <nav aria-label="On this page">
              <h2>On this page</h2>
              <ol>{document.sections.map((section) => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ol>
            </nav>
          </aside>
          <article className={styles.article} data-radius-surface="card">
            <p className={styles.summary}>{document.summary}</p>
            {document.sections.map((section, index) => (
              <section key={section.id} id={section.id} className={styles.section} aria-labelledby={`${section.id}-title`}>
                <h2 id={`${section.id}-title`}>{index + 1}. {section.title}</h2>
                {section.content}
              </section>
            ))}
          </article>
        </div>
      </main>
      <footer className={styles.footer}>
        <span>MeghVault</span>
        <Link to="/auth">Sign in to MeghVault</Link>
        <Link to={active === "terms" ? "/privacy" : "/terms"}>{active === "terms" ? "Read the Privacy Policy" : "Read the Terms of Service"}</Link>
      </footer>
    </div>
  );
}
