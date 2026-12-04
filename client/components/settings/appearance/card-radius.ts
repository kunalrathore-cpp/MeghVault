export const CARD_RADIUS_STYLES = ["slightly-rounded", "balanced", "more-rounded"] as const;

export type CardRadiusStyle = (typeof CARD_RADIUS_STYLES)[number];

export const DEFAULT_CARD_RADIUS_STYLE: CardRadiusStyle = "balanced";

export type CardRadiusOption = {
  id: CardRadiusStyle;
  label: string;
  description: string;
};

export const cardRadiusOptions: readonly CardRadiusOption[] = [
  {
    id: "slightly-rounded",
    label: "Slightly rounded",
    description: "Subtle and clean",
  },
  {
    id: "balanced",
    label: "Balanced",
    description: "Our recommended style",
  },
  {
    id: "more-rounded",
    label: "More rounded",
    description: "Extra soft and modern",
  },
];
