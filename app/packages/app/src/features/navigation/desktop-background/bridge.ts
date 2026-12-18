import { getDesktopHost, type DesktopQuickAskBridge } from "@/desktop/host";

export function getQuickAskBridge(): DesktopQuickAskBridge | null {
  return getDesktopHost()?.quickAsk ?? null;
}

export function isQuickAskWindow(): boolean {
  return getQuickAskBridge()?.isQuickAskWindow === true;
}
