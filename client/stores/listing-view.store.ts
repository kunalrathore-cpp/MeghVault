"use client";

import { useEffect } from "react";
import { create } from "zustand";

type ListingView = "grid" | "list";
type ListingScope = "files" | "starred" | "trash" | "recent";
type ListingViewState = {
  views: Record<ListingScope, ListingView>;
  setView: (scope: ListingScope, view: ListingView) => void;
};

const storageKey = (scope: ListingScope) => `meghvault:${scope}-listing-view:v1`;
const defaults: Record<ListingScope, ListingView> = { files: "grid", starred: "grid", trash: "list", recent: "grid" };

const useListingViewStore = create<ListingViewState>((set) => ({
  views: defaults,
  setView: (scope, view) => {
    set((state) => state.views[scope] === view ? state : { views: { ...state.views, [scope]: view } });
    try { window.localStorage.setItem(storageKey(scope), view); } catch { /* Keep the preference in memory. */ }
  },
}));

/** Keep existing per-page preferences and hydrate only after the initial render. */
export function useListingView(scope: ListingScope): readonly [ListingView, (view: ListingView) => void] {
  const view = useListingViewStore((state) => state.views[scope]);
  const setView = useListingViewStore((state) => state.setView);
  useEffect(() => {
    const restore = () => {
      try {
        const saved = window.localStorage.getItem(storageKey(scope));
        const next = saved === "grid" || saved === "list" ? saved : defaults[scope];
        useListingViewStore.setState((state) => state.views[scope] === next ? state : { views: { ...state.views, [scope]: next } });
      } catch { /* Keep the in-memory preference if storage is unavailable. */ }
    };
    restore();
    const onStorage = (event: StorageEvent) => { if (event.key === null || event.key === storageKey(scope)) restore(); };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [scope]);
  return [view, (next) => setView(scope, next)];
}
