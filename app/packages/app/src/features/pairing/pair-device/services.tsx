import { createContext, useContext } from "react";
import type { PropsWithChildren } from "react";
import type { DesktopHostBridge } from "@/desktop/host";
import type { ClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import type { OwnerLanConfig, OwnerLanState } from "@getpaseo/protocol/owner-lan";
import type { PreviewLanState } from "@/features/mobile-viewer/client-preview";
import type { OwnerOverlayAdapterRequest } from "@getpaseo/protocol/owner-overlay";

export type PairDevicePreview = Pick<
  ClientPreviewBridge,
  | "hostState"
  | "approve"
  | "revoke"
  | "streamSources"
  | "teamList"
  | "teamCreate"
  | "teamInvitation"
  | "teamMembers"
  | "teamKick"
  | "teamBan"
  | "teamBans"
  | "teamUnban"
  | "teamDelete"
  | "lanState"
  | "saveLan"
>;
export interface PairDeviceServices {
  remote: true;
  owner: Pick<
    NonNullable<DesktopHostBridge["remoteOwner"]>,
    | "hostState"
    | "manageHost"
    | "approve"
    | "setToggles"
    | "setPermissions"
    | "revoke"
    | "setWake"
    | "lanState"
    | "saveLan"
    | "saveOverlay"
    | "lanPin"
  > & {
    /** List or choose the host's VPN adapter (ADR-0323). */
    overlayAdapter?(input: OwnerOverlayAdapterRequest): Promise<unknown>;
  };
  preview: PairDevicePreview;
  selfId?: string;
  restart(): Promise<void>;
  saveNetwork(input: {
    owner?: OwnerLanConfig;
    preview?: OwnerLanConfig;
  }): Promise<{ owner: OwnerLanState; preview: PreviewLanState }>;
}
const Services = createContext<PairDeviceServices | null>(null);
export function PairDeviceServicesProvider({
  services,
  children,
}: PropsWithChildren<{ services: PairDeviceServices }>) {
  return <Services.Provider value={services}>{children}</Services.Provider>;
}
export function usePairDeviceServices() {
  return useContext(Services);
}
