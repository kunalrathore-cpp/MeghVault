import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { ShareFilter, SortOrder } from "@/components/shared/shared-content.data";

export type SharedViewMode = "list" | "grid";

type SharedUiState = {
  activeFilter: ShareFilter;
  searchQuery: string;
  sortOrder: SortOrder;
  viewMode: SharedViewMode;
  setActiveFilter: (filter: ShareFilter) => void;
  setSearchQuery: (query: string) => void;
  setSortOrder: (order: SortOrder) => void;
  setViewMode: (mode: SharedViewMode) => void;
};

type PersistedSharedUiState = Pick<SharedUiState, "viewMode">;

const sharedUiStorage: StateStorage = {
  getItem: (name) => {
    const value = localStorage.getItem(name);
    if (value === "list" || value === "grid") return JSON.stringify({ state: { viewMode: value }, version: 0 });
    return value;
  },
  setItem: (name, value) => localStorage.setItem(name, value),
  removeItem: (name) => localStorage.removeItem(name),
};

export const useSharedUiStore = create<SharedUiState>()(
  persist<SharedUiState, [], [], PersistedSharedUiState>(
    (set) => ({
      activeFilter: "all",
      searchQuery: "",
      sortOrder: "recent",
      viewMode: "list",
      setActiveFilter: (activeFilter) => set({ activeFilter }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setSortOrder: (sortOrder) => set({ sortOrder }),
      setViewMode: (viewMode) => set({ viewMode }),
    }),
    {
      name: "shared_resource_view_mode",
      storage: createJSONStorage(() => sharedUiStorage),
      partialize: (state) => ({ viewMode: state.viewMode }),
      skipHydration: true,
    },
  ),
);
