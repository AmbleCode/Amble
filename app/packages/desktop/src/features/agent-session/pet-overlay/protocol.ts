// Messages between the app window and its pop-out pet window. Both ends validate with these
// readers, because either renderer could send anything. Shared by Electron main only; the
// renderer has its own typed copy in the app package.

export const PET_OVERLAY_CHANNELS = {
  open: "amble:pet-overlay:open",
  close: "amble:pet-overlay:close",
  setBounds: "amble:pet-overlay:set-bounds",
  ignoreMouse: "amble:pet-overlay:ignore-mouse",
  state: "amble:pet-overlay:state",
  control: "amble:pet-overlay:control",
} as const;

/** Catalog sheets load only from petdex's CDN. */
export const PET_SHEET_ORIGIN = "https://assets.petdex.dev/";
/**
 * A pet the person imported has no address another window can open, so its sheet travels as a PNG or
 * WebP data URL. Bounded to the library's 4 MiB sheet limit as base64, plus the prefix.
 */
const IMPORTED_SHEET = /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_IMPORTED_SHEET_CHARS = Math.ceil((4 * 1024 * 1024) / 3) * 4 + 64;

function isSheetSource(value: string): boolean {
  if (value.startsWith(PET_SHEET_ORIGIN)) return value.length <= 512;
  return value.length <= MAX_IMPORTED_SHEET_CHARS && IMPORTED_SHEET.test(value);
}
const PET_STATES = new Set(["idle", "wave", "run", "failed", "review", "jump", "waiting"]);
const MAX_LINE_LENGTH = 200;

/** The pet a message is about: one pinned bot. A message without one addresses the legacy `default`. */
export const DEFAULT_PET_ID = "default";
const PET_ID = /^[A-Za-z0-9_.:-]{1,80}$/;

/** A pet id, or null when it is present but not a plain short identifier. */
export function readPetId(value: unknown): string | null {
  if (value === undefined || value === null) return DEFAULT_PET_ID;
  return typeof value === "string" && PET_ID.test(value) ? value : null;
}

export interface PetOverlayState {
  spritesheetUrl: string;
  state: string;
  /** Rendered pet height in pixels. */
  size: number;
  /** A short speech-bubble line, or null. */
  line: string | null;
  /** Counts up each time a star burst should play. */
  burst: number;
}

export function readOverlayState(value: unknown): PetOverlayState | null {
  if (typeof value !== "object" || value === null) return null;
  const { spritesheetUrl, state, size, line, burst } = value as Record<string, unknown>;
  if (typeof spritesheetUrl !== "string" || !isSheetSource(spritesheetUrl)) return null;
  if (typeof state !== "string" || !PET_STATES.has(state)) return null;
  if (typeof size !== "number" || !Number.isFinite(size) || size < 20 || size > 800) return null;
  if (line !== null && (typeof line !== "string" || line.length > MAX_LINE_LENGTH)) return null;
  if (typeof burst !== "number" || !Number.isInteger(burst) || burst < 0) return null;
  return { spritesheetUrl, state, size, line: line as string | null, burst };
}

export type PetOverlayControl =
  | { type: "toggle-app" }
  | { type: "open-app" }
  | { type: "ask" }
  | { type: "bounds"; bounds: { x: number; y: number; width: number; height: number } }
  | { type: "scale"; direction: -1 | 1 }
  | { type: "closed" }
  | { type: "ready" };

const CONTROL_TYPES = new Set([
  "toggle-app",
  "open-app",
  "ask",
  "bounds",
  "scale",
  "closed",
  "ready",
]);

/** Only the listed control types, with their fields checked; anything else is dropped. */
export function readOverlayControl(
  value: unknown,
  readBounds: (value: unknown) => { x: number; y: number; width: number; height: number } | null,
): PetOverlayControl | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const type = record.type;
  if (typeof type !== "string" || !CONTROL_TYPES.has(type)) return null;
  if (type === "bounds") {
    const bounds = readBounds(record.bounds);
    return bounds ? { type, bounds } : null;
  }
  if (type === "scale") {
    return record.direction === 1 || record.direction === -1
      ? { type, direction: record.direction }
      : null;
  }
  return { type } as PetOverlayControl;
}
