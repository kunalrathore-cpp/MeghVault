
import { Cloud, FileSpreadsheet, Play, Scissors } from "lucide-react";
import { useEffect, useState } from "react";
import { getHomeGreeting, millisecondsToNextMinute } from "@/lib/home-greeting";
import styles from "./HomeHeroBanner.module.css";

type HomeHeroBannerProps = { userName?: string };

export function HomeHeroBanner({ userName }: HomeHeroBannerProps) {
  const [greeting, setGreeting] = useState(() => getHomeGreeting());
  const displayName = userName?.trim();

  useEffect(() => {
    let timer: number;
    const updateGreeting = () => {
      window.clearTimeout(timer);
      setGreeting(getHomeGreeting());
      timer = window.setTimeout(updateGreeting, millisecondsToNextMinute());
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") updateGreeting();
    };
    timer = window.setTimeout(updateGreeting, millisecondsToNextMinute());
    window.addEventListener("focus", updateGreeting);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", updateGreeting);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <section className={styles.banner} data-radius-surface="panel" data-theme-surface="heading" aria-labelledby="home-hero-title">
      <div className={styles.bannerContent}>
        <h1 className={styles.title} id="home-hero-title">
          {greeting}{displayName ? <>,{" "}<span>{displayName}</span></> : null}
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


