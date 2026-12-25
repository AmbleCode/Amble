import { isIP } from "node:net";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

export interface PreviewLanSelection {
  interfaceName: string;
  address: string;
  port?: number;
}
type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;
function ipv4(value: string): number | null {
  if (isIP(value) !== 4) return null;
  return value.split(".").reduce((result, octet) => (result * 256 + Number(octet)) >>> 0, 0);
}
function privateAddress(value: number): boolean {
  return value >>> 24 === 10 || value >>> 20 === 0xac1 || value >>> 16 === 0xc0a8;
}
/** Selected address/subnet eligibility is not proof an OS adapter is physical. */
export function selectedPreviewLan(
  selection: PreviewLanSelection,
  interfaces: Interfaces = networkInterfaces(),
) {
  const entry = interfaces[selection.interfaceName]?.find(
    (item) => item.address === selection.address && item.family === "IPv4" && !item.internal,
  );
  const address = ipv4(selection.address);
  const mask = entry ? ipv4(entry.netmask) : null;
  if (!entry || address === null || !privateAddress(address) || mask === null)
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const inverse = ~mask >>> 0;
  if (inverse < 3 || inverse > 0x00ffffff || (inverse & (inverse + 1)) !== 0)
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const network = (address & mask) >>> 0;
  const broadcast = (network | inverse) >>> 0;
  if (
    !privateAddress(network) ||
    !privateAddress(broadcast) ||
    address === network ||
    address === broadcast
  )
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return { address: selection.address, network, broadcast, mask };
}
export function allowsPreviewLanPeer(
  selection: PreviewLanSelection,
  local: string | undefined,
  remote: string | undefined,
  interfaces: Interfaces = networkInterfaces(),
): boolean {
  try {
    const subnet = selectedPreviewLan(selection, interfaces);
    const peer = remote === undefined ? null : ipv4(remote);
    return (
      local === subnet.address &&
      peer !== null &&
      privateAddress(peer) &&
      peer > subnet.network &&
      peer < subnet.broadcast &&
      (peer & subnet.mask) >>> 0 === subnet.network
    );
  } catch {
    return false;
  }
}

/**
 * Owner-overlay direct preview (Tailscale-style RFC 6598 addresses). This mirrors the owner
 * overlay classifier in `remote-access/overlay-network.ts`; keeping the check here lets the
 * preview listener validate its own bound interface without a feature-to-feature dependency.
 */
const OVERLAY_INTERFACE_NAME = /tailscale|utun|wireguard|\bwg\d/i;

function sharedAddress(value: number): boolean {
  return value >>> 22 === 0x191;
}

export interface PreviewOverlaySelection {
  interfaceName: string;
  address: string;
  port?: number;
}

export function selectedPreviewOverlay(
  selection: PreviewOverlaySelection,
  interfaces: Interfaces = networkInterfaces(),
) {
  const entry = interfaces[selection.interfaceName]?.find(
    (item) => item.address === selection.address && item.family === "IPv4" && !item.internal,
  );
  const address = ipv4(selection.address);
  if (
    !entry ||
    address === null ||
    !sharedAddress(address) ||
    !OVERLAY_INTERFACE_NAME.test(selection.interfaceName)
  )
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return { address: selection.address, port: selection.port ?? 6791 };
}

/** Both sides must be in the shared range and the local side the selected address. */
export function allowsPreviewOverlayPeer(
  selection: PreviewOverlaySelection,
  local: string | undefined,
  remote: string | undefined,
  interfaces: Interfaces = networkInterfaces(),
): boolean {
  try {
    const overlay = selectedPreviewOverlay(selection, interfaces);
    const peer = remote === undefined ? null : ipv4(remote);
    return local === overlay.address && peer !== null && sharedAddress(peer);
  } catch {
    return false;
  }
}
export function previewLanSelection(environment: NodeJS.ProcessEnv): PreviewLanSelection | null {
  const interfaceName = environment.AMBLE_PREVIEW_LAN_INTERFACE;
  const address = environment.AMBLE_PREVIEW_LAN_ADDRESS;
  if (
    interfaceName === undefined &&
    address === undefined &&
    environment.AMBLE_PREVIEW_LAN_PORT === undefined
  )
    return null;
  if (!interfaceName || interfaceName.length > 200 || !address || isIP(address) !== 4)
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const port =
    environment.AMBLE_PREVIEW_LAN_PORT === undefined
      ? 6791
      : Number(environment.AMBLE_PREVIEW_LAN_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return { interfaceName, address, port };
}
