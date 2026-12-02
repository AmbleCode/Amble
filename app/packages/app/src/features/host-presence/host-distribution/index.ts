import { getElectronHost } from "@/desktop/electron/host";

export type DesktopDistribution = "direct" | "mac-app-store-host";

/** Read-only preload identity. Older direct-distribution preloads omit the field. */
export function getDesktopDistribution(): DesktopDistribution {
  return getElectronHost()?.distribution === "mac-app-store-host" ? "mac-app-store-host" : "direct";
}

export function isMacAppStoreDesktop(): boolean {
  return getDesktopDistribution() === "mac-app-store-host";
}

/** Client edition never removes another computer's advertised installer controls. */
export function allowsHostInstallers({
  serverId,
  localServerId,
  distribution = getDesktopDistribution(),
}: {
  serverId: string;
  localServerId: string | null;
  distribution?: DesktopDistribution;
}): boolean {
  return (
    distribution !== "mac-app-store-host" ||
    !localServerId ||
    serverId.trim() !== localServerId.trim()
  );
}
