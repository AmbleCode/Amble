// BotLook: how a Bot is drawn (ADR-0164 decision 4). Components ask how to draw a Bot, never
// which look is on. The ball's seed uses the standard 32-bit FNV-1a hash (OpenBot's orb seed), so
// a Bot keeps its colour when renamed.
//
// Adapted from OpenBot (MIT, Copyright (c) 2026 CopilotKit, github.com/CopilotKit/OpenBot,
// upstream revision 1348fc64834d249a711eb61d65c734ff38500386):
// app/src/lib/orb-palette.ts (eight seed palettes and the FNV-1a palette index). Amble's palettes
// hold three stops each so a ball and its custom colours share one model. Modified by Amble.
import { customIdOfChoice } from "../custom-pets";
import { petSlugOfChoice, type PetEntry } from "../petdex";

/** Every look id this build knows by name. Order and spelling are saved values: never reuse or rename. */
export const BOT_LOOK_IDS = ["pet", "orb", "face", "mascot-static"] as const;
export type BotLookId = (typeof BOT_LOOK_IDS)[number];

/**
 * The looks this build can draw. `pet` means each Bot shows its own look (its ball or pet);
 * `orb` means every Bot shows its ball (its own colours when set, otherwise seeded). `face` and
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

/** Two to four orb colours, uppercase hex. (The saved `ball:` prefix is an old name and stays.) */
export type BallColors =
  | readonly [string, string]
  | readonly [string, string, string]
  | readonly [string, string, string, string];

export const BALL_CHOICE_PREFIX = "ball:";

const BALL_CHOICE = /^ball:(#[0-9a-fA-F]{6})(?:,#[0-9a-fA-F]{6}){1,3}$/;

/** Reads a `ball:#a,#b[,#c[,#d]]` choice. Anything else is not a custom orb. */
export function parseBallChoice(choice: string | undefined): BallColors | null {
  if (!choice?.startsWith(BALL_CHOICE_PREFIX)) return null;
  if (!BALL_CHOICE.test(choice)) return null;
  return choice
    .slice(BALL_CHOICE_PREFIX.length)
    .split(",")
    .map((stop) => stop.toUpperCase()) as unknown as BallColors;
}

/** The saved `mascot` value for a custom orb. */
export function ballChoiceId(colors: BallColors): string {
  return `${BALL_CHOICE_PREFIX}${colors.map((color) => color.toUpperCase()).join(",")}`;
}

export function isBallChoice(choice: string | undefined): boolean {
  return parseBallChoice(choice) !== null;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * Eight gradient balls. Order is part of the contract: a seed's index here is its colour, so
 * reordering or inserting would recolour every seeded Bot. Change a palette in its place instead.
 * Colours are adapted from OpenBot's orb-palette.ts (MIT): each stop keeps the same hue family as
 * its original, bright to deep, tuned so every palette stays distinct beside the others.
 */
export const ORB_PALETTES: readonly BallColors[] = [
  ["#A8F5E3", "#17D6A8", "#5A66E8"],
  ["#CBD5FF", "#7EA6FF", "#3F4BC7"],
  ["#BDE8FF", "#4DA9FF", "#2E56C9"],
  ["#B5FFF4", "#12D5D0", "#1973B8"],
  ["#FFF0A1", "#FFB13D", "#D96B1F"],
  ["#FFC6D3", "#FF6A86", "#9E2F6E"],
  ["#E6CBFF", "#B97AFF", "#5A46D4"],
  ["#D9F99D", "#47D98A", "#0E8B74"],
];

export const ORB_PALETTE_COUNT = ORB_PALETTES.length;

/** The ball's palette slot for a seed. The seed is the Bot id, never the name, so a rename keeps it. */
export function orbPaletteIndex(seed: string): number {
  if (!seed) return 0;
  let hash = FNV_OFFSET;
  for (let index = 0; index < seed.length; index++) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return (hash >>> 0) % ORB_PALETTE_COUNT;
}

/** The three stops of a seeded ball. */
export function ballSeedColors(seed: string): BallColors {
  return ORB_PALETTES[orbPaletteIndex(seed)] ?? ORB_PALETTES[0]!;
}

/**
 * What one Bot is drawn from, in fallback order: custom ball colours, a resolved pet, then a
 * seeded ball. A saved 2D character id is never rewritten; it seeds the ball from that id so the
 * Bot keeps a stable, distinct colour after the built-in character art is gone.
 */
export type BotLookSource =
  | { kind: "sheet"; pet: PetEntry }
  | { kind: "catalog"; pet: PetEntry }
  | {
      kind: "ball";
      colors: BallColors;
      seed: string;
      paletteIndex: number;
      /** True when the colours came from a saved `ball:` choice rather than a seed. */
      custom: boolean;
    };

export interface BotLookSourceInput {
  look: DrawableBotLookId;
  /** The Bot id (the default ball seed). */
  botId: string;
  /** The Bot's saved `mascot` choice, or an explicit override. */
  choice: string | undefined;
  /** The pet the choice names, when it resolved to one (imported sheet or catalog). */
  pet: PetEntry | null;
}

function isPetChoice(choice: string | undefined): boolean {
  return petSlugOfChoice(choice) !== null || customIdOfChoice(choice) !== null;
}

/** A legacy saved character id (anything that is not a pet or a ball) seeds its own ball. */
function ballSeed(botId: string, choice: string | undefined): string {
  return choice && !isPetChoice(choice) && !isBallChoice(choice) ? choice : botId;
}

function seededBall(seed: string): BotLookSource {
  return {
    kind: "ball",
    colors: ballSeedColors(seed),
    seed,
    paletteIndex: orbPaletteIndex(seed),
    custom: false,
  };
}

/**
 * The look for one Bot. A custom ball is always its colours; under the global Orb look
 * (`orb`) every Bot shows its ball (custom colours stay, a pet or missing choice seeds from the
 * Bot id); under `pet` a resolved pet draws its sheet, and everything else is a seeded ball.
 */
export function resolveBotLookSource(input: BotLookSourceInput): BotLookSource {
  const { look, botId, choice, pet } = input;
  const custom = parseBallChoice(choice);
  if (custom) {
    return {
      kind: "ball",
      colors: custom,
      seed: botId,
      paletteIndex: orbPaletteIndex(botId),
      custom: true,
    };
  }
  // The global Orb look seeds from the Bot id, as the old global orb did.
  if (look === "orb") return seededBall(botId);
  if (pet) {
    return {
      kind: customIdOfChoice(choice) !== null ? "sheet" : "catalog",
      pet,
    };
  }
  return seededBall(ballSeed(botId, choice));
}
