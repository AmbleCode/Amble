import { getDesktopHost } from "@/desktop/host";

export function isDetachedPanelWindow(): boolean {
  return Boolean(getDesktopHost()?.window?.detachedTabToken);
}

export function shouldShowWindowAppChrome(enabled: boolean): boolean {
  return enabled && !isDetachedPanelWindow();
}
