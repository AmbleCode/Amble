import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

export interface DesktopInputPreferences {
  swapMouseButtons: boolean;
  reverseScrolling: boolean;
}

/** Keep each press paired with its original button even if preferences change mid-drag. */
export function createDesktopInputMapper(getPreference: () => DesktopInputPreferences) {
  const held = new Map<string, "left" | "middle" | "right">();
  let heldSwap: boolean | null = null;
  return (event: StreamInputEvent): StreamInputEvent => {
    const preference = getPreference();
    if (event.kind === "scroll" && preference.reverseScrolling)
      return { ...event, dx: -event.dx || 0, dy: -event.dy || 0 };
    if ((event.kind !== "pointer" && event.kind !== "pointer-relative") || event.down === undefined)
      return event;
    const physical = event.button ?? "left";
    const swap = heldSwap ?? preference.swapMouseButtons;
    let button = held.get(physical) ?? physical;
    if (!held.has(physical) && swap && physical !== "middle")
      button = physical === "left" ? "right" : "left";
    if (event.down) held.set(physical, button);
    else held.delete(physical);
    heldSwap = held.size > 0 ? swap : null;
    // Preserve older peers' omitted default button when no remapping is needed.
    if (button === event.button || (event.button === undefined && button === "left")) return event;
    return { ...event, button };
  };
}

interface GatewayMouseState {
  x: number;
  y: number;
  left: boolean;
  right: boolean;
  middle: boolean;
  up: boolean;
  down: boolean;
}

/** Guacamole sends full button states; retain the mapping through the entire chord. */
export function createGatewayMouseMapper(getPreference: () => DesktopInputPreferences) {
  let heldSwap: boolean | null = null;
  return (state: GatewayMouseState): GatewayMouseState => {
    const preference = getPreference();
    const swap = heldSwap ?? preference.swapMouseButtons;
    heldSwap = state.left || state.right ? swap : null;
    return {
      ...state,
      left: swap ? state.right : state.left,
      right: swap ? state.left : state.right,
      up: preference.reverseScrolling ? state.down : state.up,
      down: preference.reverseScrolling ? state.up : state.down,
    };
  };
}
