// What the app window and the pop-out pet window say to each other (the desktop main process
// validates the same shapes: packages/desktop/src/features/agent-session/pet-overlay/protocol.ts). Readers
// here drop anything unexpected, because either side could receive a payload from anywhere.
import type { PetState } from "../pet-sheet";

const PET_STATES = new Set<string>(["idle", "wave", "run", "failed", "review", "jump", "waiting"]);

export interface OverlayState {
  spritesheetUrl: string;
  state: PetState;
  /** Rendered pet height in pixels. */
  size: number;
  line: string | null;
  /** Counts up each time a star burst should play. */
  burst: number;
}

export function readOverlayState(value: unknown): OverlayState | null {
  if (typeof value !== "object" || value === null) return null;
  const { spritesheetUrl, state, size, line, burst } = value as Record<string, unknown>;
  if (typeof spritesheetUrl !== "string") return null;
  // Main only ever forwards petdex CDN sheets; an image data URL is accepted too so a sheet can be
  // drawn without the network.
  if (!spritesheetUrl.startsWith("https://") && !spritesheetUrl.startsWith("data:image/")) {
    return null;
  }
  if (typeof state !== "string" || !PET_STATES.has(state)) return null;
  if (typeof size !== "number" || !Number.isFinite(size) || size < 20 || size > 800) return null;
  if (line !== null && (typeof line !== "string" || line.length > 200)) return null;
  if (typeof burst !== "number" || !Number.isInteger(burst) || burst < 0) return null;
  return { spritesheetUrl, state: state as PetState, size, line, burst };
}

export interface ScreenBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type OverlayControl =
  | { type: "ready" }
  | { type: "ask" }
  | { type: "bounds"; bounds: ScreenBounds }
  | { type: "scale"; direction: -1 | 1 }
  | { type: "closed" };

export function readScreenBounds(value: unknown): ScreenBounds | null {
  if (typeof value !== "object" || value === null) return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  for (const part of [x, y, width, height]) {
    if (typeof part !== "number" || !Number.isFinite(part)) return null;
  }
  return { x: x as number, y: y as number, width: width as number, height: height as number };
}

export function readOverlayControl(value: unknown): OverlayControl | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (record.type === "ready" || record.type === "closed" || record.type === "ask")
    return { type: record.type };
  if (record.type === "scale") {
    return record.direction === 1 || record.direction === -1
      ? { type: "scale", direction: record.direction }
      : null;
  }
  if (record.type === "bounds") {
    const bounds = readScreenBounds(record.bounds);
    return bounds ? { type: "bounds", bounds } : null;
  }
  return null;
}

/** Room around the pet for its speech bubble and a few pixels of slack on each side. */
export const OVERLAY_PAD = 12;
export const OVERLAY_BUBBLE_ROOM = 72;

/** The window that holds a pet of this height: pet, bubble above it, padding around. */
export function overlayWindowSize(petHeight: number): { width: number; height: number } {
  const petWidth = Math.round(petHeight * (192 / 208));
  return {
    width: Math.max(220, petWidth + OVERLAY_PAD * 2),
    height: petHeight + OVERLAY_BUBBLE_ROOM + OVERLAY_PAD,
  };
}

/**
 * The window size for a page drawn at the desktop interface size: the pet's page measures in its
 * own pixels and the window is sized in screen ones. Adapted from petWindows.ts in Hermes Conduit
 * Desktop (MIT, Copyright (c) 2026 Eric). Rounded to the offered zoom steps.
 */
export function zoomedRoom(
  room: { width: number; height: number },
  outerWidth: number,
  innerWidth: number,
): { width: number; height: number } {
  const ratio = innerWidth > 0 ? Math.round((outerWidth / innerWidth) * 20) / 20 : 1;
  const zoom = ratio >= 0.75 && ratio <= 2 ? ratio : 1;
  return { width: Math.round(room.width * zoom), height: Math.round(room.height * zoom) };
}

/** Keep the pet's feet where they were when the window changes size. */
export function resizeAnchoredAtFeet(
  current: ScreenBounds,
  next: { width: number; height: number },
): ScreenBounds {
  return {
    x: Math.round(current.x + (current.width - next.width) / 2),
    y: Math.round(current.y + current.height - next.height),
    width: next.width,
    height: next.height,
  };
}

/** Whether the alpha at (x, y) of an image is opaque enough to catch the pointer. */
export function isOpaqueAt(
  read: (x: number, y: number) => Uint8ClampedArray,
  x: number,
  y: number,
  threshold = 16,
): boolean {
  try {
    return read(x, y)[3] > threshold;
  } catch {
    // An unreadable canvas cannot be tested, so the pet stays solid rather than unreachable.
    return true;
  }
}
