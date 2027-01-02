import type { ReactNode } from "react";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { getDesktopHost } from "@/desktop/host";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { useLocalDaemonServerIdState } from "@/hooks/use-is-local-daemon";
import { useConnectionSettings, type ConnectionSettingsModel } from "./connection-settings";
import { PairDeviceServicesProvider, type PairDeviceServices } from "./services";
import { useRemotePairedDevices } from "./use-remote-paired-devices";

export interface HostNetworkScope {
  /** Changes when the computer or the account does, so drafts never carry across. */
  key: string;
  /** Null on the desktop app's own computer, which uses the desktop bridges. */
  services: PairDeviceServices | null;
  /** False while the other computer is unreachable; its drafts are kept but not offered. */
  online: boolean;
}

/**
 * Where a computer's network settings can be reached from here: the desktop app's own computer,
 * or another one this connection holds Full Access to. Null means there is nothing to show. The
 * host still authorizes every change.
 */
export function useHostNetworkScope(serverId: string): HostNetworkScope | null {
  const local = useLocalDaemonServerIdState();
  const { connected, allowed, supported, services, accountGeneration } =
    useRemotePairedDevices(serverId);
  if (local.status !== "resolved") return null;
  if (local.serverId === serverId) {
    const desktop = getDesktopHost();
    // Both bridges are needed, as on the paired devices page.
    if (!desktop?.remoteOwner || !getClientPreviewBridge()) return null;
    return { key: serverId, services: null, online: true };
  }
  if (!allowed || !supported || !services) return null;
  return { key: `${serverId}:${accountGeneration}`, services, online: connected };
}

function NetworkModel({ children }: { children: (model: ConnectionSettingsModel) => ReactNode }) {
  return children(useConnectionSettings());
}

/** Runs `children` with the computer's local network model, read through the right bridges. */
export function HostNetwork({
  scope,
  children,
}: {
  scope: HostNetworkScope;
  children: (model: ConnectionSettingsModel) => ReactNode;
}) {
  const visible = usePanelVisible();
  const content = <NetworkModel key={scope.key}>{children}</NetworkModel>;
  if (!scope.services) return content;
  return (
    <PairDeviceServicesProvider services={scope.services}>
      <PanelVisibilityProvider visible={visible && scope.online}>{content}</PanelVisibilityProvider>
    </PairDeviceServicesProvider>
  );
}
