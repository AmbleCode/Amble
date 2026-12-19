import { getDesktopHost, type DesktopFloatingLiveCardBridge } from "@/desktop/host";

/** The desktop floating-card bridge, present only in a desktop build that ships it. */
export function getFloatingLiveCardBridge(): DesktopFloatingLiveCardBridge | null {
  const bridge = getDesktopHost()?.floatingLiveCard;
  return bridge &&
    typeof bridge.open === "function" &&
    typeof bridge.close === "function" &&
    typeof bridge.sendState === "function" &&
    typeof bridge.sendControl === "function" &&
    typeof bridge.onState === "function" &&
    typeof bridge.onControl === "function"
    ? bridge
    : null;
}

/** True inside the floating card window itself. */
export function isFloatingLiveCardWindow(): boolean {
  return getFloatingLiveCardBridge()?.isOverlayWindow === true;
}

/** Whether this app window can float a card into a desktop Picture in Picture window. */
export function canFloatLiveCards(): boolean {
  const bridge = getFloatingLiveCardBridge();
  return bridge !== null && !bridge.isOverlayWindow;
}
