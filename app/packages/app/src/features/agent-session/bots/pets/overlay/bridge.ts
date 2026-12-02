import { getDesktopHost, type DesktopPetOverlayBridge } from "@/desktop/host";

/** The pop-out pet bridge, present only in a desktop build that ships it. */
export function getPetOverlayBridge(): DesktopPetOverlayBridge | null {
  const bridge = getDesktopHost()?.petOverlay;
  return bridge && typeof bridge.open === "function" && typeof bridge.sendState === "function"
    ? bridge
    : null;
}

/** True inside the pop-out window itself, which draws only the pet. */
export function isPetOverlayWindow(): boolean {
  return getPetOverlayBridge()?.isOverlayWindow === true;
}

/** Whether this app window can pop its pet out onto the desktop. */
export function canPopOutPet(): boolean {
  const bridge = getPetOverlayBridge();
  return bridge !== null && !bridge.isOverlayWindow;
}
