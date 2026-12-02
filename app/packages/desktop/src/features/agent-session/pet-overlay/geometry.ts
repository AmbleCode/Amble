// Where the pop-out pet window may sit. Portions Copyright (c) 2025 Nous Research (MIT; see
// legal/third-party-notices.txt). Pure, so it is tested without Electron.
//
// The renderer remembers where the transparent window was dropped. If that spot was on a monitor
// that has since been unplugged, reusing it would create an invisible, always-on-top window the
// person cannot find. The window is therefore kept wholly inside a connected display's work area.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayArea {
  workArea: Rect;
}

export const PET_OVERLAY_MIN_SIZE = 80;
export const PET_OVERLAY_MAX_SIZE = 1200;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/** Whether `value` is a rectangle of finite numbers. */
export function readRect(value: unknown): Rect | null {
  if (typeof value !== "object" || value === null) return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  for (const part of [x, y, width, height]) {
    if (typeof part !== "number" || !Number.isFinite(part)) return null;
  }
  return { x: x as number, y: y as number, width: width as number, height: height as number };
}

function overlapArea(a: Rect, b: Rect): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? width * height : 0;
}

/** Keep the whole rectangle inside `area`: size capped to the area, then the origin clamped. */
export function clampRectToArea(rect: Rect, area: Rect): Rect {
  const width = clamp(
    Math.round(rect.width),
    PET_OVERLAY_MIN_SIZE,
    Math.min(PET_OVERLAY_MAX_SIZE, Math.round(area.width)),
  );
  const height = clamp(
    Math.round(rect.height),
    PET_OVERLAY_MIN_SIZE,
    Math.min(PET_OVERLAY_MAX_SIZE, Math.round(area.height)),
  );
  return {
    x: clamp(Math.round(rect.x), area.x, area.x + area.width - width),
    y: clamp(Math.round(rect.y), area.y, area.y + area.height - height),
    width,
    height,
  };
}

function areaForAnchor(displays: readonly DisplayArea[], anchor: Rect | null): Rect | null {
  if (anchor) {
    const cx = anchor.x + anchor.width / 2;
    const cy = anchor.y + anchor.height / 2;
    const containing = displays.find(({ workArea: a }) => {
      return cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height;
    });
    if (containing) return containing.workArea;
  }
  return displays[0]?.workArea ?? null;
}

/**
 * The rectangle the window may use. A request that overlaps a display is clamped wholly into the
 * work area it overlaps most. A request on no display is centred on the display holding `anchor`
 * (the window the person is using), or the first display. Returns null for garbage input.
 */
export function resolveOverlayBounds(
  requested: unknown,
  displays: readonly DisplayArea[],
  anchor: Rect | null,
): Rect | null {
  const rect = readRect(requested);
  if (!rect) return null;
  if (displays.length === 0) return rect;
  let best: DisplayArea | null = null;
  let bestArea = 0;
  for (const display of displays) {
    const area = overlapArea(rect, display.workArea);
    if (area > bestArea) {
      best = display;
      bestArea = area;
    }
  }
  if (best) return clampRectToArea(rect, best.workArea);
  const area = areaForAnchor(displays, anchor);
  if (!area) return rect;
  const { width, height } = clampRectToArea(rect, area);
  return {
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    width,
    height,
  };
}

/**
 * Whether the window may start click-through. Pointer moves are forwarded to a click-through
 * window only on macOS and Windows; on Linux it would never hear the cursor return to the pet.
 */
export function overlayClickThroughSupported(platform: string = process.platform): boolean {
  return platform !== "linux";
}

/**
 * Whether closing the overlay should tell the app to pop the pet back in. Not while the app is
 * quitting: that echo would clear the saved "popped out" flag and the pet would not return.
 */
export function shouldPopInOnOverlayClosed(input: {
  appQuitting: boolean;
  originAlive: boolean;
}): boolean {
  return !input.appQuitting && input.originAlive;
}
