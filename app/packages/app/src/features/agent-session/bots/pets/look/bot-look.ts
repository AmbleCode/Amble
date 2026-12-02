// BotLook: how a Bot is drawn (ADR-0164 decision 4). Components ask how to draw a Bot, never
// which look is on. The orb seed uses the standard 32-bit FNV-1a hash so a seed keeps its
// palette index.
import { customIdOfChoice } from "../custom-pets";
import { petSlugOfChoice, type PetEntry } from "../petdex";

/** Every look id this build knows by name. Order and spelling are saved values: never reuse or rename. */
export const BOT_LOOK_IDS = ["pet", "orb", "face", "mascot-static"] as const;
export type BotLookId = (typeof BOT_LOOK_IDS)[number];

/**
 * The looks this build can draw. `pet` resolves to exactly what Bots show today (an imported or
 * catalog pet, else the default character); `orb` draws the seeded orb for every Bot. `face` and
 * `mascot-static` stay reserved: they read as the default and are never rewritten.
 */
export const DRAWABLE_BOT_LOOK_IDS = ["pet", "orb"] as const;
export type DrawableBotLookId = (typeof DRAWABLE_BOT_LOOK_IDS)[number];
export const DEFAULT_BOT_LOOK_ID: DrawableBotLookId = "pet";

export interface BotLookReading {
  /** The look to draw: the saved id when this build can draw it, otherwise the default. */
  id: DrawableBotLookId;
  /** What was saved, exactly as saved. Null when nothing is saved. Never rewritten by a reader. */
  raw: string | null;
  /** True when `raw` names a look this build draws. False for nothing saved, a reserved id or an unknown one. */
  drawn: boolean;
}

/**
 * Reads a saved look value. An id this build does not draw (a newer build's id, a reserved id, junk)
 * reads as the default. This is a pure read: the caller keeps `raw` and writes it back unchanged, so an
 * older or newer build still finds its own id.
 */
export function readBotLook(raw: unknown): BotLookReading {
  if (typeof raw !== "string") return { id: DEFAULT_BOT_LOOK_ID, raw: null, drawn: false };
  const drawn = (DRAWABLE_BOT_LOOK_IDS as readonly string[]).includes(raw);
  return {
    id: drawn ? (raw as DrawableBotLookId) : DEFAULT_BOT_LOOK_ID,
    raw,
    drawn,
  };
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
export const ORB_PALETTE_COUNT = 8;

/** The orb's palette slot for a seed. The seed is the Bot id, never the name, so a rename keeps it. */
export function orbPaletteIndex(seed: string): number {
  if (!seed) return 0;
  let hash = FNV_OFFSET;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0) % ORB_PALETTE_COUNT;
}

/** What one Bot is drawn from, in fallback order: sheet, catalog pet, default character, seeded orb. */
export type BotLookSource =
  | { kind: "sheet"; pet: PetEntry }
  | { kind: "catalog"; pet: PetEntry }
  | {
      kind: "character";
      /** A saved character id, or undefined for the automatic pick. Pet ids are never passed on. */
      choice: string | undefined;
    }
  | { kind: "orb"; seed: string; paletteIndex: number };

export interface BotLookSourceInput {
  look: DrawableBotLookId;
  /** The Bot id (the orb seed and the automatic character pick). */
  botId: string;
  /** The Bot's saved `mascot` choice, or an explicit override. */
  choice: string | undefined;
  /** The pet the choice names, when it resolved to one (imported sheet or catalog). */
  pet: PetEntry | null;
  /** False only when no bundled character can be drawn. Today one always can. */
  characterAvailable?: boolean;
}

/**
 * The fallback chain for one Bot. A pet that does not resolve (unknown slug, sheet no reachable
 * computer holds) falls to the character, never to a blank, as the mascot did before this seam.
 */
export function resolveBotLookSource(input: BotLookSourceInput): BotLookSource {
  const { look, botId, choice, pet, characterAvailable = true } = input;
  if (look === "orb") return { kind: "orb", seed: botId, paletteIndex: orbPaletteIndex(botId) };
  if (pet) return { kind: customIdOfChoice(choice) !== null ? "sheet" : "catalog", pet };
  if (characterAvailable) {
    const petChoice = petSlugOfChoice(choice) !== null || customIdOfChoice(choice) !== null;
    return { kind: "character", choice: petChoice ? undefined : choice };
  }
  return { kind: "orb", seed: botId, paletteIndex: orbPaletteIndex(botId) };
}
