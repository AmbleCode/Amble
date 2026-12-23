// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { RefObject } from "react";
import type { KeyboardInputEvent } from "./overlays";
export interface OverlayRegistration {
  active: boolean;
  layer: number;
  /**
   * Keys the overlay handles. Native forwards only these. On web, declaring "Tab" hands Tab to
   * `onKeyDown` instead of the focus trap.
   */
  keys: readonly string[];
  onKeyDown(event: KeyboardInputEvent): boolean;
  /**
   * Where focus goes when the overlay closes: an element, or any handle with `focus()`. Defaults
   * to whatever had focus when the overlay opened.
   */
  restoreFocusRef?: RefObject<unknown>;
  manageFocus?: boolean;
  /**
   * Where focus lands when an overlay that manages focus opens. Defaults to `first-control`.
   * Pass `container` for an overlay that opens without the user asking: keys typed for the screen
   * beneath then reach the overlay itself, not a button in it, and Tab still enters it.
   */
  initialFocus?: "first-control" | "container";
  /** Read live DOM readiness before initial focus or an outside-focus redirect. Web only. */
  isFocusReady?: (scope: HTMLElement) => boolean;
}
