// Pets a person imports themselves: a sprite sheet image from their own computer. The sheet is kept
// in this browser's local database and copied to the person's own computers that keep a pet
// library, so their other devices show it too (never bundled, never sent to another service). They
// are the person's own responsibility for licence, and only the web and desktop renderer can draw
// them. With no copy reachable, a bot that chose one shows its normal character.
import { FRAME_H, FRAME_W } from "./pet-sheet";

export const CUSTOM_CHOICE_PREFIX = "mypet:";
// Matches the host library (SONG_PET_MAX_SHEET_BYTES), so an import that is accepted can always sync.
export const MAX_SHEET_BYTES = 4 * 1024 * 1024;
export const MAX_NAME_LENGTH = 40;
export const MAX_CUSTOM_PETS = 40;
const ACCEPTED_TYPES = ["image/webp", "image/png"] as const;
// Sheets are drawn on a 192 x 208 grid; allow a few pixels of export slack.
const GRID_SLACK_PX = 6;
const SUPPORTED_GRIDS = [
  { columns: 8, rows: 9 },
  { columns: 9, rows: 8 },
] as const;

export interface CustomPetRecord {
  id: string;
  name: string;
  createdAt: number;
  width: number;
  height: number;
  bytes: number;
}

/** What the picker and the renderer need to show one imported pet. */
export interface CustomPetEntry {
  slug: string;
  displayName: string;
  creator: string;
  spritesheetUrl: string;
  custom: true;
}

export function customChoiceId(id: string): string {
  return `${CUSTOM_CHOICE_PREFIX}${id}`;
}

/** The id an icon choice names when it is an imported pet, or null. */
export function customIdOfChoice(choice: string | undefined): string | null {
  return choice?.startsWith(CUSTOM_CHOICE_PREFIX)
    ? choice.slice(CUSTOM_CHOICE_PREFIX.length) || null
    : null;
}

export type SheetProblem =
  | "type"
  | "too-large"
  | "unreadable"
  | "grid"
  | "name"
  | "limit"
  | "storage";

/** A short, plain name for a file: its name without the extension, trimmed and bounded. */
export function nameFromFile(fileName: string): string {
  const base = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base.slice(0, MAX_NAME_LENGTH);
}

export function cleanName(name: string): string {
  // Drop control characters (code points below space, and delete) before collapsing whitespace.
  const printable = Array.from(name.replace(/[\t\n\r]/g, " "))
    .filter((char) => {
      const code = char.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f;
    })
    .join("");
  return printable.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
}

/** Whether a file can be a sheet before reading its pixels. */
export function checkSheetFile(file: { type: string; size: number }): SheetProblem | null {
  if (!(ACCEPTED_TYPES as readonly string[]).includes(file.type)) return "type";
  if (file.size > MAX_SHEET_BYTES) return "too-large";
  if (file.size <= 0) return "unreadable";
  return null;
}

/** Whether the image is laid out as a petdex sheet: 8 columns by 9 rows, or 9 by 8, of 192 x 208. */
export function checkSheetDimensions(width: number, height: number): SheetProblem | null {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return "unreadable";
  const fits = SUPPORTED_GRIDS.some(
    (grid) =>
      Math.abs(width - grid.columns * FRAME_W) <= GRID_SLACK_PX &&
      Math.abs(height - grid.rows * FRAME_H) <= GRID_SLACK_PX,
  );
  return fits ? null : "grid";
}

export function toEntry(record: CustomPetRecord, url: string): CustomPetEntry {
  return {
    slug: record.id,
    displayName: record.name,
    creator: "You",
    spritesheetUrl: url,
    custom: true,
  };
}

/** One entry per pet id, first wins: Command Center and pickers key rows by it, so a repeat would crash them. */
export function uniqueBySlug<T extends { slug: string }>(entries: readonly T[]): T[] {
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.slug)) return false;
    seen.add(entry.slug);
    return true;
  });
}

export function newCustomId(random: () => string = () => crypto.randomUUID()): string {
  return random()
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 36);
}

export const SHEET_PROBLEM_MESSAGES: Record<SheetProblem, string> = {
  type: "Choose a WebP or PNG sprite sheet.",
  "too-large": "That file is too large. Sprite sheets can be up to 4 MB.",
  unreadable: "That image could not be read.",
  grid: "That image is not laid out as a pet sheet (8 columns by 9 rows of 192 × 208 pixels, 1536 × 1872 in all).",
  name: "Give the pet a name.",
  limit: "You have imported as many pets as this device keeps. Remove one first.",
  storage: "This device could not store the sheet.",
};
