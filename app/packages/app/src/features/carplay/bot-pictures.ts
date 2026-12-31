/**
 * Which picture CarPlay draws for a Bot: the first idle frame of its Pet's sprite sheet. Pure
 * rules only (no React, no native modules), so the choice and the file naming are tested
 * without a phone. The car's own drawing (circle, ring, state badge) is the native side's.
 */
import { customIdOfChoice } from "../agent-session/bots/pets/custom-pets";
import { resolveBotLookSource, type BallColors } from "../agent-session/bots/pets/look/bot-look";
import { petForChoice } from "../agent-session/bots/pets/petdex";
import { FRAME_H, FRAME_W } from "../agent-session/bots/pets/pet-sheet";

/** The still the car shows: the first frame of the idle row, which every sheet layout shares. */
export const CARPLAY_PET_FRAME = {
  originX: 0,
  originY: 0,
  width: FRAME_W,
  height: FRAME_H,
} as const;

export interface CarPlayPetSheets {
  /** Fetched host sheets by pet id, with the revision each was fetched at. */
  [petId: string]: { revision: string; url: string } | undefined;
}

export interface CarPlayPetSource {
  /** Changes whenever the drawn picture would: a different Pet, or a replaced sheet. */
  key: string;
  /** Where the whole sprite sheet can be read. */
  uri: string;
}

/**
 * The sheet a Bot's saved icon names, or null when it has no Pet the phone can draw (a ball, a
 * built-in character, no choice, or an imported Pet whose sheet has not arrived yet).
 */
export function carPlayPetSource(
  choice: string | undefined,
  sheets: CarPlayPetSheets,
): CarPlayPetSource | null {
  const customId = customIdOfChoice(choice);
  if (customId) {
    const sheet = sheets[customId];
    return sheet ? { key: `mypet:${customId}:${sheet.revision}`, uri: sheet.url } : null;
  }
  const pet = petForChoice(choice);
  return pet ? { key: `pet:${pet.slug}`, uri: pet.spritesheetUrl } : null;
}

/**
 * The colours of a Bot's ball, as the phone draws it: its own when chosen, else seeded. A Bot
 * that shows a Pet gets its seeded colours, which the car uses until the Pet can be drawn.
 */
export function carPlayBallColors(botId: string, choice: string | undefined): BallColors {
  const source = resolveBotLookSource({ look: "pet", botId, choice, pet: null });
  // With no Pet resolved the source is always a ball.
  return source.kind === "ball" ? source.colors : ["#CBD5FF", "#3F4BC7"];
}

function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A new name whenever the picture changes, so the car draws a replaced Pet again. */
export function carPlayPictureFileName(botId: string, key: string): string {
  const safeBot = botId.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 60);
  return `${safeBot}.${hashText(key)}.png`;
}

/** The prefix every picture of one Bot shares, so older ones can be cleared. */
export function carPlayPictureFilePrefix(botId: string): string {
  return `${botId.replace(/[^A-Za-z0-9-]/g, "_").slice(0, 60)}.`;
}
