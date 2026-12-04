"use client";

import { create } from "zustand";

type MainLayoutState = {
  isSidebarCollapsed: boolean;
  isMobileSidebarOpen: boolean;
  isSidebarResizing: boolean;
  sidebarWidth: number;
  toggleSidebar: () => void;
  expandSidebar: () => void;
  expandSidebarFully: () => void;
  collapseSidebar: () => void;
  setSidebarWidth: (width: number) => void;
  persistSidebarWidth: () => void;
  setSidebarResizing: (isResizing: boolean) => void;
  openMobileSidebar: () => void;
  closeMobileSidebar: () => void;
};

export const FULL_SIDEBAR_WIDTH = 300;
export const MIN_EXPANDED_SIDEBAR_WIDTH = 260;
export const SIDEBAR_COLLAPSE_THRESHOLD = 240;
export const MAIN_SIDEBAR_COLLAPSED_STORAGE_KEY = "meghvault-sidebar-collapsed";
export const MAIN_SIDEBAR_WIDTH_STORAGE_KEY = "meghvault-sidebar-width";
let sidebarWidthSaveTimer: ReturnType<typeof setTimeout> | null = null;

function saveSidebarCollapsedPreference(isCollapsed: boolean) {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem(MAIN_SIDEBAR_COLLAPSED_STORAGE_KEY, String(isCollapsed));
    document.documentElement.dataset.sidebarCollapsed = String(isCollapsed);
  } catch {
    // Keep sidebar controls usable when browser storage is unavailable.
  }
}

export function getFullSidebarWidth() {
  const proportionalWidth =
    typeof window === "undefined"
      ? FULL_SIDEBAR_WIDTH
      : Math.floor(window.innerWidth * 0.2);

  return Math.min(
    FULL_SIDEBAR_WIDTH,
    Math.max(MIN_EXPANDED_SIDEBAR_WIDTH, proportionalWidth),
  );
}

function getSidebarWidthBounds() {
  const maxWidth = getFullSidebarWidth();

  return {
    minWidth: Math.min(SIDEBAR_COLLAPSE_THRESHOLD, maxWidth),
    maxWidth,
  };
}

function normalizeSidebarWidth(width: number) {
  const { minWidth, maxWidth } = getSidebarWidthBounds();
  return Math.min(Math.max(width, minWidth), maxWidth);
}

function persistSidebarWidthPreference(width: number) {
  if (typeof window === "undefined") return;

  const normalizedWidth = normalizeSidebarWidth(width);
  if (sidebarWidthSaveTimer) clearTimeout(sidebarWidthSaveTimer);
  sidebarWidthSaveTimer = null;
  try {
    window.localStorage.setItem(MAIN_SIDEBAR_WIDTH_STORAGE_KEY, String(normalizedWidth));
  } catch {
    // Keep resizing available when browser storage is unavailable.
  }

  document.documentElement.dataset.sidebarWidth = String(normalizedWidth);
  document.documentElement.style.setProperty("--mv-sidebar-width", `${normalizedWidth}px`);
}

function syncSidebarWidthPreference(width: number, persistImmediately = false) {
  if (typeof window === "undefined") return;

  const normalizedWidth = normalizeSidebarWidth(width);
  document.documentElement.dataset.sidebarWidth = String(normalizedWidth);
  document.documentElement.style.setProperty("--mv-sidebar-width", `${normalizedWidth}px`);

  if (persistImmediately) {
    persistSidebarWidthPreference(normalizedWidth);
    return;
  }

  if (sidebarWidthSaveTimer) clearTimeout(sidebarWidthSaveTimer);
  sidebarWidthSaveTimer = setTimeout(() => {
    persistSidebarWidthPreference(normalizedWidth);
  }, 150);
}

export const useMainLayoutStore = create<MainLayoutState>((set, get) => ({
  isSidebarCollapsed: false,
  isMobileSidebarOpen: false,
  isSidebarResizing: false,
  sidebarWidth: 300,
  toggleSidebar: () => {
    const isSidebarCollapsed = !get().isSidebarCollapsed;
    saveSidebarCollapsedPreference(isSidebarCollapsed);

    if (isSidebarCollapsed) {
      persistSidebarWidthPreference(get().sidebarWidth);
      set({ isSidebarCollapsed: true });
      return;
    }

    set({ isSidebarCollapsed: false });
  },
  expandSidebar: () => {
    saveSidebarCollapsedPreference(false);
    set({ isSidebarCollapsed: false });
  },
  expandSidebarFully: () => {
    saveSidebarCollapsedPreference(false);
    const { maxWidth } = getSidebarWidthBounds();
    syncSidebarWidthPreference(maxWidth, true);
    set({
      isSidebarCollapsed: false,
      sidebarWidth: Math.min(FULL_SIDEBAR_WIDTH, maxWidth),
    });
  },
  collapseSidebar: () => {
    saveSidebarCollapsedPreference(true);
    persistSidebarWidthPreference(get().sidebarWidth);
    set({ isSidebarCollapsed: true });
  },
  setSidebarWidth: (width) => {
    const normalizedWidth = normalizeSidebarWidth(width);
    syncSidebarWidthPreference(normalizedWidth);
    set({ sidebarWidth: normalizedWidth });
  },
  persistSidebarWidth: () => persistSidebarWidthPreference(get().sidebarWidth),
  setSidebarResizing: (isSidebarResizing) => set({ isSidebarResizing }),
  openMobileSidebar: () => set({ isMobileSidebarOpen: true }),
  closeMobileSidebar: () => set({ isMobileSidebarOpen: false }),
}));

export function restoreSidebarLayoutPreference() {
  if (typeof window === "undefined") return;

  let isSidebarCollapsed = false;
  let sidebarWidth = getFullSidebarWidth();

  try {
    isSidebarCollapsed = window.localStorage.getItem(MAIN_SIDEBAR_COLLAPSED_STORAGE_KEY) === "true";
    const storedWidth = Number(window.localStorage.getItem(MAIN_SIDEBAR_WIDTH_STORAGE_KEY));
    if (Number.isFinite(storedWidth) && storedWidth > 0) {
      sidebarWidth = normalizeSidebarWidth(storedWidth);
    }
  } catch {
    // Use the default expanded layout when browser storage is unavailable.
  }

  document.documentElement.dataset.sidebarCollapsed = String(isSidebarCollapsed);
  document.documentElement.dataset.sidebarWidth = String(sidebarWidth);
  document.documentElement.style.setProperty("--mv-sidebar-width", `${sidebarWidth}px`);
  useMainLayoutStore.setState({ isSidebarCollapsed, sidebarWidth });
}
