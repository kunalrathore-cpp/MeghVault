export type AccentColorId =
  | "ocean-blue"
  | "vyo-onyx"
  | "midnight-azure"
  | "graphite-studio"
  | "copper-slate"
  | "ember-orange"
  | "sunlit-yellow"
  | "grove-green"
  | "studio-rose"
  | "signal-red"
  | "barbie-pink"
  | "aurora-teal"
  | "brainwave-slate"
  | "velvet-lilac"
  | "champagne-noir"
  | "electric-lime";

export const DEFAULT_ACCENT_COLOR: AccentColorId = "ocean-blue";

export type AccentColorOption = {
  id: AccentColorId;
  name: readonly [string, string];
  value: string;
};

export const accentColorOptions: readonly AccentColorOption[] = [
  { id: "ocean-blue", name: ["Ocean", "Blue"], value: "#1388f5" },
  { id: "vyo-onyx", name: ["Vyo", "Onyx"], value: "#2c3544" },
  { id: "midnight-azure", name: ["Midnight", "Azure"], value: "#1e4d8b" },
  { id: "graphite-studio", name: ["Graphite", "Studio"], value: "#6030ad" },
  { id: "copper-slate", name: ["Copper", "Slate"], value: "#a05e3c" },
  { id: "ember-orange", name: ["Ember", "Orange"], value: "#ff661f" },
  { id: "sunlit-yellow", name: ["Sunlit", "Yellow"], value: "#f3b51c" },
  { id: "grove-green", name: ["Grove", "Green"], value: "#1ba86f" },
  { id: "studio-rose", name: ["Studio", "Rose"], value: "#b54263" },
  { id: "signal-red", name: ["Signal", "Red"], value: "#f12c35" },
  { id: "barbie-pink", name: ["Barbie", "Pink"], value: "#e923a5" },
  { id: "aurora-teal", name: ["Aurora", "Teal"], value: "#15b5c4" },
  { id: "brainwave-slate", name: ["Brainwave", "Slate"], value: "#416586" },
  { id: "velvet-lilac", name: ["Velvet", "Lilac"], value: "#7253d7" },
  { id: "champagne-noir", name: ["Champagne", "Noir"], value: "#948347" },
  { id: "electric-lime", name: ["Electric", "Lime"], value: "#82a900" },
];

export const accentColorValues = Object.fromEntries(
  accentColorOptions.map(({ id, value }) => [id, value]),
) as Readonly<Record<AccentColorId, string>>;
