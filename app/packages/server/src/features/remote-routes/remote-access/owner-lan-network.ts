import { isIP } from "node:net";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

export interface OwnerLanSelection {
  interfaceName: string;
  address: string;
  port?: number;
}
export function ownerLanSelection(environment: NodeJS.ProcessEnv): OwnerLanSelection | null {
  const interfaceName = environment.AMBLE_OWNER_LAN_INTERFACE;
  const address = environment.AMBLE_OWNER_LAN_ADDRESS;
  const rawPort = environment.AMBLE_OWNER_LAN_PORT;
  if (interfaceName === undefined && address === undefined && rawPort === undefined) return null;
  const port = rawPort === undefined ? 6792 : Number(rawPort);
  if (
    !interfaceName ||
    interfaceName.length > 200 ||
    !address ||
    isIP(address) !== 4 ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535
  )
    throw new Error("OWNER_LAN_UNAVAILABLE");
  return { interfaceName, address, port };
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
export function selectedOwnerLan(
  selection: OwnerLanSelection,
  interfaces: Interfaces = networkInterfaces(),
) {
  const entry = interfaces[selection.interfaceName]?.find(
    (item) => item.address === selection.address && item.family === "IPv4" && !item.internal,
  );
  const address = ipv4(selection.address);
  const mask = entry ? ipv4(entry.netmask) : null;
  if (!entry || address === null || !privateAddress(address) || mask === null)
    throw new Error("OWNER_LAN_UNAVAILABLE");
  const inverse = ~mask >>> 0;
  if (inverse < 3 || inverse > 0x00ffffff || (inverse & (inverse + 1)) !== 0)
    throw new Error("OWNER_LAN_UNAVAILABLE");
  const network = (address & mask) >>> 0;
  const broadcast = (network | inverse) >>> 0;
  if (
    !privateAddress(network) ||
    !privateAddress(broadcast) ||
    address === network ||
    address === broadcast
  )
    throw new Error("OWNER_LAN_UNAVAILABLE");
  return { address: selection.address, network, broadcast, mask };
}
export const DEFAULT_OWNER_LAN_PORT = 6792;

// Virtual/overlay adapters stay eligible but rank below a real LAN adapter so a
// fresh install does not advertise on Hyper-V vEthernet, a container bridge or a
// VPN tunnel before the physical NIC.
const VIRTUAL_INTERFACE =
  /vEthernet|hyper-?v|vmware|virtualbox|vbox|docker|virbr|veth|^br-|tun|tap|utun|tailscale|zerotier|wsl|loopback|npcap|bluetooth|wireguard|\bwg\d|hamachi|radmin|ppp|teredo|isatap|6to4|vpn/i;
const PHYSICAL_INTERFACE = /^(?:en|eth|ethernet|wlan|wi-?fi|local area connection|lan)/i;

function interfaceRank(name: string): number {
  if (VIRTUAL_INTERFACE.test(name)) return 2;
  return PHYSICAL_INTERFACE.test(name) ? 0 : 1;
}

/**
 * Best automatically advertised address when no explicit owner-LAN value exists.
 * Eligibility is exactly `selectedOwnerLan`'s, so loopback, link-local and
 * unusable masks are never chosen. Physical adapters outrank unknown ones, which
 * outrank virtual/overlay adapters, with a deterministic name/address tiebreak.
 */
export function defaultOwnerLanSelection(
  interfaces: Interfaces = networkInterfaces(),
  port: number = DEFAULT_OWNER_LAN_PORT,
): OwnerLanSelection | null {
  const candidates: Array<{ selection: OwnerLanSelection; rank: number }> = [];
  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      const selection = { interfaceName, address: entry.address, port };
      try {
        selectedOwnerLan(selection, interfaces);
      } catch {
        continue;
      }
      candidates.push({ selection, rank: interfaceRank(interfaceName) });
    }
  }
  candidates.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.selection.interfaceName.localeCompare(b.selection.interfaceName) ||
      a.selection.address.localeCompare(b.selection.address),
  );
  return candidates[0]?.selection ?? null;
}

export function allowsOwnerLanPeer(
  selection: OwnerLanSelection,
  local: string | undefined,
  remote: string | undefined,
  interfaces: Interfaces = networkInterfaces(),
): boolean {
  try {
    const subnet = selectedOwnerLan(selection, interfaces);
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
