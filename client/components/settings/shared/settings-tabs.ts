import type { LucideIcon } from "lucide-react";
import { Palette, Settings2, ShieldCheck, Layers } from "lucide-react";

export type SettingsTabId = "appearance" | "privacy-security" | "account" | "subscription";

export type SettingsTab = {
  id: SettingsTabId;
  label: string;
  Icon: LucideIcon;
};

export const settingsTabs: readonly SettingsTab[] = [
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "privacy-security", label: "Privacy & Security", Icon: ShieldCheck },
  { id: "account", label: "Account", Icon: Settings2 },
  { id: "subscription", label: "Subscription", Icon: Layers },
];

export function getSettingsTab(tabId: SettingsTabId) {
  return settingsTabs.find((tab) => tab.id === tabId) ?? settingsTabs[0];
}
