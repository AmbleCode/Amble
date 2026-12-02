import type { HostDirectoryOffer, HostPlatform } from "@getpaseo/protocol/host-directory";
import { UNKNOWN_COMPUTER_NAME } from "../../../utils/host-display-name.js";

const PLATFORMS: Partial<Record<NodeJS.Platform, HostPlatform>> = {
  darwin: "macos",
  win32: "windows",
  linux: "linux",
};

type RelayOffer = Pick<
  HostDirectoryOffer,
  "serverId" | "daemonPublicKeyB64" | "relayEndpoint" | "relayUseTls"
>;

/**
 * The account directory entry: the relay offer plus the display-only name and platform other
 * devices list this computer by. Pairing and invitation offers do not carry them.
 */
export function hostDirectoryOffer(
  relay: RelayOffer,
  computer: { name: string; platform: NodeJS.Platform },
): HostDirectoryOffer {
  const platform = PLATFORMS[computer.platform];
  return {
    ...relay,
    ...(computer.name !== UNKNOWN_COMPUTER_NAME ? { hostname: computer.name } : {}),
    ...(platform ? { platform } : {}),
  };
}
