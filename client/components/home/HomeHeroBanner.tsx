
import { Cloud, FileSpreadsheet, Play, Scissors } from "lucide-react";
import { useEffect, useState } from "react";
import styles from "./HomeHeroBanner.module.css";

type HomeHeroBannerProps = { userName?: string };

function getGreeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function HomeHeroBanner({ userName }: HomeHeroBannerProps) {
  const [greeting, setGreeting] = useState("");

  useEffect(() => {
    const updateGreeting = window.setTimeout(() => setGreeting(getGreeting(new Date().getHours())), 0);
    return () => window.clearTimeout(updateGreeting);
  }, []);

  return (
    <section className={styles.banner} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="home-hero-title">
      <div className={styles.bannerContent}>
        <h1 className={styles.title} id="home-hero-title">
          {greeting || "Welcome"}{userName ? <>,<span>{userName}</span></> : null}
        </h1>
        <p className={styles.description}>Your workspace is secure, organized, and synced across your connected clouds.</p>
      </div>

      <div className={styles.illustration} aria-hidden="true">
        <div className={styles.skyRibbon} data-theme-decor="ribbon" />
        <div className={`${styles.floatingFile} ${styles.pdfFile}`}><Scissors /></div>
        <div className={`${styles.floatingFile} ${styles.sheetFile}`}><FileSpreadsheet /></div>
        <div className={`${styles.floatingFile} ${styles.videoFile}`}><Play /></div>
        <div className={styles.cloudGlow} data-theme-decor="cloud" />
        <div className={styles.cloudBack} data-theme-decor="cloud" />
        <div className={styles.cloudFront} data-theme-decor="cloud" />
        <div className={styles.folderIllustration}><div className={styles.folderTab} /><div className={styles.folderBody}><Cloud className={styles.folderCloud} /></div></div>
      </div>
    </section>
  );
}


