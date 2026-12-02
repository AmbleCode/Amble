import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";
import {
  MAX_WAKE_TARGETS,
  isLocalWakeAddress,
  isValidWakeMac,
  type WakeTarget,
} from "./contract.js";

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>;

/**
 * Discover the local wake adapters a granted device may broadcast to.
 *
 * Broadcast is derived from each adapter's address/netmask (never the `/cidr` field),
 * loopback and non-IPv4 entries are skipped, and the result is deduplicated and capped.
 * Mirrors the legacy desktop `localWakeTargets` owner; that path is retired at cutover.
 */
export function localWakeTargets(interfaces: Interfaces = networkInterfaces()): WakeTarget[] {
  const targets: WakeTarget[] = [];
  for (const addresses of Object.values(interfaces)) {
    for (const address of addresses ?? []) {
      if (address.internal || address.family !== "IPv4") continue;
      const broadcast = subnetBroadcast(address.address, address.netmask);
      if (broadcast === null || !isValidWakeMac(address.mac) || !isLocalWakeAddress(broadcast)) {
        continue;
      }
      const duplicate = targets.some(
        (target) => target.mac === address.mac && target.broadcast === broadcast,
      );
      if (!duplicate) targets.push({ mac: address.mac, broadcast });
    }
  }
  return targets.slice(0, MAX_WAKE_TARGETS);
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
