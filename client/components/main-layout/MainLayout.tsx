
import { Suspense, useEffect, type ReactNode } from "react";
import { MainSidebar } from "@/components/main-layout/MainSidebar";
import { MobileNavigation } from "@/components/main-layout/MobileNavigation";
import {
  restoreSidebarLayoutPreference,
  useMainLayoutStore,
} from "@/stores/main-layout.store";
import styles from "./MainLayout.module.css";

type MainLayoutProps = {
  children: ReactNode;
};

function SidebarFallback() {
  return (
    <div className={styles.sidebarFallback} aria-hidden="true">
      <span className={styles.sidebarSkeletonBrand} />
      <span className={styles.sidebarSkeletonNav}>
        {Array.from({ length: 8 }, (_, index) => <i key={index} />)}
      </span>
      <span className={styles.sidebarSkeletonProfile} />
    </div>
  );
}

export function MainLayout({ children }: MainLayoutProps) {
  const isSidebarCollapsed = useMainLayoutStore((state) => state.isSidebarCollapsed);
  const isSidebarResizing = useMainLayoutStore((state) => state.isSidebarResizing);

  useEffect(() => {
    restoreSidebarLayoutPreference();
  }, []);

  return (
    <div
      className={`${styles.shell} ${isSidebarCollapsed ? styles.sidebarCollapsed : ""} ${isSidebarResizing ? styles.sidebarResizing : ""}`}
    >
      <div className={styles.desktopNavigation}>
        <Suspense fallback={<SidebarFallback />}>
          <MainSidebar />
        </Suspense>
      </div>
      <div className={styles.workspace} data-radius-surface="full-viewport-panel">
        <main className={styles.content}>{children}</main>
      </div>
      <Suspense fallback={null}><MobileNavigation /></Suspense>
    </div>
  );
}
