import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import {
  MAX_WAKE_TARGETS,
  isLocalWakeAddress,
  isValidWakeMac,
  type WakeTarget,
} from "./contract.js";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

export interface LocalWakeTargetsOptions {
  /** Local IPv4 of the OS default-route adapter, when known. Ranks that adapter first. */
  readonly defaultRouteAddress?: string | null;
}

// Adapters that cannot carry a LAN wake packet to the host's physical NIC. "Ethernet 3" on
// Windows can be a VirtualBox host-only adapter, so the MAC prefixes matter as much as names.
const VIRTUAL_INTERFACE =
  /vEthernet|hyper-?v|vmware|virtualbox|vbox|docker|virbr|veth|^br-|tun|tap|utun|tailscale|zerotier|wsl|loopback|npcap|bluetooth|wireguard|\bwg\d|hamachi|radmin|ppp|teredo|isatap|6to4|vpn|virtual|host-only|vmnet|vboxnet/i;
const VIRTUAL_MAC_PREFIXES = [
  "0a:00:27", // VirtualBox host-only
  "08:00:27", // VirtualBox
  "00:15:5d", // Hyper-V / WSL vEthernet
  "00:05:69", // VMware
  "00:0c:29",
  "00:1c:14",
  "00:50:56",
  "02:42", // Docker bridge containers
];
const PHYSICAL_INTERFACE = /^(?:en|eth|ethernet|wlan|wi-?fi|local area connection|lan)/i;
const WIRELESS_INTERFACE = /^(?:wl|wlan|wi-?fi|wireless)/i;

/**
 * Discover the local wake adapters a granted device may use.
 *
 * Broadcast is derived from each adapter's address/netmask (never the `/cidr` field). Loopback,
 * non-IPv4 entries, virtual/overlay adapters and APIPA link-local autoconfiguration are skipped.
 * Physical adapters rank ahead of unknown ones; a known default-route address ranks first. The
 * host's own address is carried alongside the broadcast so clients can also unicast to it.
 */
export function localWakeTargets(
  interfaces: Interfaces = networkInterfaces(),
  options: LocalWakeTargetsOptions = {},
): WakeTarget[] {
  const candidates: Array<{
    target: WakeTarget;
    defaultRoute: boolean;
    physical: boolean;
    wireless: boolean;
    interfaceName: string;
  }> = [];
  for (const [interfaceName, addresses] of Object.entries(interfaces)) {
    if (VIRTUAL_INTERFACE.test(interfaceName)) continue;
    for (const address of addresses ?? []) {
      if (address.internal || address.family !== "IPv4") continue;
      if (isLinkLocalAutoconfig(address.address)) continue;
      if (isVirtualWakeMac(address.mac)) continue;
      const broadcast = subnetBroadcast(address.address, address.netmask);
      if (
        broadcast === null ||
        !isValidWakeMac(address.mac) ||
        !isLocalWakeAddress(broadcast) ||
        !isLocalWakeAddress(address.address)
      ) {
        continue;
      }
      const target: WakeTarget = {
        mac: address.mac,
        broadcast,
        address: address.address,
      };
      if (
        candidates.some(
          (item) =>
            item.target.mac === target.mac &&
            item.target.broadcast === target.broadcast &&
            item.target.address === target.address,
        )
      ) {
        continue;
      }
      candidates.push({
        target,
        defaultRoute: options.defaultRouteAddress === address.address,
        physical: PHYSICAL_INTERFACE.test(interfaceName),
        wireless: WIRELESS_INTERFACE.test(interfaceName),
        interfaceName,
      });
    }
  }
  candidates.sort(
    (a, b) =>
      Number(b.defaultRoute) - Number(a.defaultRoute) ||
      Number(b.physical) - Number(a.physical) ||
      Number(a.wireless) - Number(b.wireless) ||
      a.interfaceName.localeCompare(b.interfaceName) ||
      (a.target.address ?? "").localeCompare(b.target.address ?? ""),
  );
  return candidates.slice(0, MAX_WAKE_TARGETS).map((candidate) => candidate.target);
}

function isLinkLocalAutoconfig(address: string): boolean {
  return address.startsWith("169.254.");
}

function isVirtualWakeMac(mac: string): boolean {
  const lower = mac.toLowerCase();
  return VIRTUAL_MAC_PREFIXES.some((prefix) => lower.startsWith(`${prefix}:`));
}

function subnetBroadcast(address: string, netmask: string): string | null {
  const ip = address.split(".").map(Number);
  const mask = netmask.split(".").map(Number);
  if (
    ip.length !== 4 ||
    mask.length !== 4 ||
    ip.some((part) => !Number.isInteger(part) || part < 0 || part > 255) ||
    mask.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  ) {
    return null;
  }
  return ip.map((part, index) => (part | (255 ^ (mask[index] ?? 0))) >>> 0).join(".");
}
