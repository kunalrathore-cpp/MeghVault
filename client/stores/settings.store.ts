"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { SettingsTabId } from "@/components/settings/shared/settings-tabs";
import { DEFAULT_PREFERENCES, preferencesSchema, preferencePatchSchema, type PreferencePatch, type PreferenceStatus, type UserPreferences } from "@/lib/preferences";
export type IconColorMode = UserPreferences["iconColorMode"];

type SettingsState = UserPreferences & {
  activeTab: SettingsTabId;
  hasHydrated: boolean;
  preferencesOwnerId: string | null;
  preferencesReady: boolean;
  pendingPreferences: PreferencePatch;
  preferencesStatus: PreferenceStatus;
  preferencesError: string;
  preferencesRetry: number;
  retryPreferences: () => void;
  setActiveTab: (tab: SettingsTabId) => void;
  setDisplayMode: (mode: UserPreferences["displayMode"]) => void;
  setCardRadiusStyle: (style: UserPreferences["cardRadiusStyle"]) => void;
  setGlassIntensity: (value: number) => void;
  selectAccentColor: (color: UserPreferences["accentColor"]) => void;
  setAccentEnabled: (enabled: boolean) => void;
  setSidebarAccentEnabled: (enabled: boolean) => void;
  setIconColorMode: (mode: IconColorMode) => void;
  setHasHydrated: (value: boolean) => void;
};
export const useSettingsStore = create<SettingsState>()(persist((set) => {
  const edit = (patch: PreferencePatch) => set((state) => ({
    ...patch,
    pendingPreferences: state.preferencesOwnerId ? { ...state.pendingPreferences, ...patch } : state.pendingPreferences,
  }));
  return {
    ...DEFAULT_PREFERENCES, activeTab: "appearance", hasHydrated: false,
    preferencesOwnerId: null, preferencesReady: false, pendingPreferences: {}, preferencesStatus: "loading", preferencesError: "", preferencesRetry: 0,
    retryPreferences: () => set((state) => ({ preferencesRetry: state.preferencesRetry + 1 })),
    setActiveTab: (activeTab) => set({ activeTab }),
    setDisplayMode: (displayMode) => edit({ displayMode }),
    setCardRadiusStyle: (cardRadiusStyle) => edit({ cardRadiusStyle }),
    setGlassIntensity: (glassIntensity) => edit({ glassIntensity }),
    selectAccentColor: (accentColor) => edit({ accentColor, accentEnabled: true }),
    setAccentEnabled: (accentEnabled) => edit({ accentEnabled }),
    setSidebarAccentEnabled: (sidebarAccentEnabled) => edit({ sidebarAccentEnabled }),
    setIconColorMode: (iconColorMode) => edit({ iconColorMode }),
    setHasHydrated: (hasHydrated) => set({ hasHydrated }),
  };
}, {
  name: "meghvault-settings",
  storage: createJSONStorage(() => {
    if (typeof window === "undefined") throw new Error("Settings persistence is only available in the browser.");
    try {
      const storage = window.localStorage;
      return {
        getItem: (name: string) => { try { return storage.getItem(name); } catch { return null; } },
        setItem: (name: string, value: string) => { try { storage.setItem(name, value); } catch { /* Server sync remains available. */ } },
        removeItem: (name: string) => { try { storage.removeItem(name); } catch { /* Storage is optional. */ } },
      };
    }
    catch { return { getItem: () => null, setItem: () => {}, removeItem: () => {} }; }
  }),
  partialize: (state) => ({
    ...Object.fromEntries(Object.keys(DEFAULT_PREFERENCES).map((key) => [key, state[key as keyof UserPreferences]])),
    activeTab: state.activeTab, preferencesOwnerId: state.preferencesOwnerId, pendingPreferences: state.pendingPreferences,
  }),
  merge: (persisted, current) => {
    const saved = persisted && typeof persisted === "object" ? persisted as Record<string, unknown> : {};
    const preferences = Object.fromEntries(Object.entries(preferencesSchema.shape).map(([key, schema]) => {
      const result = schema.safeParse(saved[key]);
      return [key, result.success ? result.data : DEFAULT_PREFERENCES[key as keyof UserPreferences]];
    }));
    const pending = preferencePatchSchema.safeParse(saved.pendingPreferences);
    return {
      ...current, ...preferences,
      activeTab: saved.activeTab === "appearance" || saved.activeTab === "privacy-security" || saved.activeTab === "account" || saved.activeTab === "subscription" ? saved.activeTab : current.activeTab,
      preferencesOwnerId: typeof saved.preferencesOwnerId === "string" ? saved.preferencesOwnerId : null,
      pendingPreferences: pending.success ? pending.data : {},
    };
  },
  onRehydrateStorage: () => (state, error) => {
    if (error) queueMicrotask(() => useSettingsStore.setState({ hasHydrated: true }));
    else state?.setHasHydrated(true);
  },
}));
