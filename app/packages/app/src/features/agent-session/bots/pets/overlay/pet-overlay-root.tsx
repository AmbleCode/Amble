import type { ReactElement } from "react";

/** The pop-out window exists only in the desktop app, which is the web renderer. */
export function PetOverlayRoot(): ReactElement | null {
  return null;
}
