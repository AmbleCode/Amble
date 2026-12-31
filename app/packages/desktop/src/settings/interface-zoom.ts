export const INTERFACE_ZOOM_LEVELS: readonly number[] = [75, 90, 100, 110, 125, 150, 175, 200];

export const DEFAULT_INTERFACE_ZOOM = 100;

export const INTERFACE_ZOOM_RESET_LEVEL = 100;

let appliedZoom = DEFAULT_INTERFACE_ZOOM;

/** The zoom last applied to a window, for windows sized before the setting can be read. */
export function noteInterfaceZoom(level: number): void {
  appliedZoom = normalizeInterfaceZoom(level);
}

/** Multiply a window's size by this so it fits its zoomed page, 1 at actual size. */
export function interfaceScale(): number {
  return appliedZoom / 100;
}

export type InterfaceZoomDirection = 1 | -1;

export type InterfaceZoomKeyIntent =
  | { type: "step"; direction: InterfaceZoomDirection }
  | { type: "reset" };

export interface InterfaceZoomKeyEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  key: string;
}

export function isInterfaceZoomLevel(value: unknown): value is number {
  return typeof value === "number" && INTERFACE_ZOOM_LEVELS.includes(value);
}

export function normalizeInterfaceZoom(value: unknown): number {
  return isInterfaceZoomLevel(value) ? value : DEFAULT_INTERFACE_ZOOM;
}

export function stepInterfaceZoom(current: number, direction: InterfaceZoomDirection): number {
  const index = INTERFACE_ZOOM_LEVELS.indexOf(normalizeInterfaceZoom(current));
  const nextIndex = Math.max(0, Math.min(INTERFACE_ZOOM_LEVELS.length - 1, index + direction));
  return INTERFACE_ZOOM_LEVELS[nextIndex];
}

export function resolveInterfaceZoomKey(
  event: InterfaceZoomKeyEvent,
): InterfaceZoomKeyIntent | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) {
    return null;
  }
  if (!["+", "=", "-", "0"].includes(event.key)) {
    return null;
  }
  if (event.key === "0") {
    return { type: "reset" };
  }
  return { type: "step", direction: event.key === "-" ? -1 : 1 };
}
