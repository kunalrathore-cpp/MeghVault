import { createAvatar } from "@dicebear/core";
import DOMPurify from "isomorphic-dompurify";
import * as lorelei from "@dicebear/lorelei";
import * as avataaars from "@dicebear/avataaars";
import * as bottts from "@dicebear/bottts";
import * as funEmoji from "@dicebear/fun-emoji";
import * as adventurer from "@dicebear/adventurer";
import * as thumbs from "@dicebear/thumbs";

const avatarCollections = [
  lorelei,
  avataaars,
  bottts,
  funEmoji,
  adventurer,
  thumbs,
];

/**
 * Synchronous avatar generator returning raw SVG or data URI
 * @param {string} [seed]
 * @returns {string} SVG Data URI string
 */
export function generateRandomAvatarSync(seed) {
  const chosenSeed =
    seed ||
    `vault_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const style =
    avatarCollections[Math.floor(Math.random() * avatarCollections.length)];

  const avatar = createAvatar(style as Parameters<typeof createAvatar>[0], {
    seed: chosenSeed,
  });

  const svg = avatar.toString();
  const cleanSvg = DOMPurify.sanitize(svg, {
    USE_PROFILES: { svg: true, svgFilters: true },
  });
  return `data:image/svg+xml;utf8,${encodeURIComponent(cleanSvg)}`;
}
