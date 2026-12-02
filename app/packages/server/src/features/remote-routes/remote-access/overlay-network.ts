import { isIP } from "node:net";
import { networkInterfaces, type NetworkInterfaceInfo } from "node:os";

export interface OverlayNetwork {
  interfaceName: string;
  address: string;
}

type Interfaces = Record<string, NetworkInterfaceInfo[] | undefined>;

// Tailscale and other WireGuard-based overlays expose a virtual adapter with one
// of these names; the RFC 6598 range below is shared with carrier-grade NAT.
const OVERLAY_INTERFACE_NAME = /tailscale|utun|wireguard|\bwg\d/i;

function ipv4(value: string): number | null {
  if (isIP(value) !== 4) return null;
  return value.split(".").reduce((result, octet) => (result * 256 + Number(octet)) >>> 0, 0);
}

/** RFC 6598 shared address space (100.64.0.0/10) used by tailnet overlays. */
function sharedAddress(value: number): boolean {
  return value >>> 22 === 0x191;
}

/**
 * Overlay candidates require both an overlay-like adapter name and an RFC 6598
 * address, so a CGNAT address on a physical adapter or an unrelated VPN is never
 * labeled an overlay. Results are deterministic for stable selection.
 */
export function overlayNetworkCandidates(
  interfaces: Interfaces = networkInterfaces(),
): OverlayNetwork[] {
  const candidates: OverlayNetwork[] = [];
  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!OVERLAY_INTERFACE_NAME.test(interfaceName)) continue;
    for (const entry of entries ?? []) {
      const address = ipv4(entry.address);
      if (entry.internal || address === null || !sharedAddress(address)) continue;
      candidates.push({ interfaceName, address: entry.address });
    }
  }
  return candidates.sort(
    (a, b) => a.interfaceName.localeCompare(b.interfaceName) || a.address.localeCompare(b.address),
  );
}

/** Best overlay address to report, or null when none is present. */
export function defaultOverlayNetwork(
  interfaces: Interfaces = networkInterfaces(),
): OverlayNetwork | null {
  return overlayNetworkCandidates(interfaces)[0] ?? null;
}

export const DEFAULT_OWNER_OVERLAY_PORT = 6792;

/** Owner opt-in for the overlay reconnect listener; off unless explicitly enabled. */
export function ownerOverlayOptIn(environment: NodeJS.ProcessEnv): boolean {
  return environment.PASEO_OWNER_OVERLAY === "1";
}

export interface OwnerOverlaySelection {
  interfaceName: string;
  address: string;
  port?: number;
  /** The Owner named this adapter as their VPN (ADR-0323); absent means auto-detected. */
  chosen?: boolean;
}

interface Range {
  base: number;
  prefix: number;
}

/** The only blocks a chosen adapter may use: RFC 1918 and RFC 6598. */
const PRIVATE_BLOCKS: Range[] = [
  { base: 0x0a000000, prefix: 8 },
  { base: 0xac100000, prefix: 12 },
  { base: 0xc0a80000, prefix: 16 },
  { base: 0x64400000, prefix: 10 },
];

const maskOf = (prefix: number) => (prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0);
const within = (value: number, range: Range) =>
  (value & maskOf(range.prefix)) >>> 0 === (range.base & maskOf(range.prefix)) >>> 0;
const blockOf = (value: number) => PRIVATE_BLOCKS.find((block) => within(value, block));

function prefixOf(netmask: string): number | null {
  const mask = ipv4(netmask);
  if (mask === null) return null;
  for (let prefix = 0; prefix <= 32; prefix++) if (maskOf(prefix) === mask) return prefix;
  return null;
}

function formatRange(range: Range): string {
  const base = (range.base & maskOf(range.prefix)) >>> 0;
  return `${[24, 16, 8, 0].map((shift) => (base >>> shift) & 255).join(".")}/${range.prefix}`;
}

/** Addresses and subnets the operating system reaches through a different adapter. */
function otherNetworks(interfaceName: string, interfaces: Interfaces) {
  const addresses: number[] = [];
  const subnets: Range[] = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    if (name === interfaceName) continue;
    for (const entry of entries ?? []) {
      const address = ipv4(entry.address);
      if (entry.internal || address === null) continue;
      addresses.push(address);
      const prefix = prefixOf(entry.netmask);
      if (prefix !== null && prefix >= 1 && prefix <= 30) subnets.push({ base: address, prefix });
    }
  }
  return { addresses, subnets };
}

/**
 * Which sources a chosen adapter admits (ADR-0323). With a real subnet (/30 or wider) it is that
 * subnet. A /31 or /32 point-to-point tunnel reports no subnet, so it is the private block of the
 * adapter's own address. Either way, an address the host reaches through another adapter by an
 * equally or more specific subnet is not on this network. Anything unclear fails closed.
 */
function chosenOverlayNetwork(selection: OwnerOverlaySelection, interfaces: Interfaces) {
  const unavailable = () => new Error("OWNER_OVERLAY_UNAVAILABLE");
  const entry = interfaces[selection.interfaceName]?.find(
    (item) => item.address === selection.address && item.family === "IPv4" && !item.internal,
  );
  const address = ipv4(selection.address);
  if (!entry || address === null) throw unavailable();
  const block = blockOf(address);
  const prefix = prefixOf(entry.netmask);
  if (!block || prefix === null) throw unavailable();
  const pointToPoint = prefix >= 31;
  if (!pointToPoint && prefix < block.prefix) throw unavailable();
  const range: Range = pointToPoint ? block : { base: address, prefix };
  const broadcast = (range.base | ~maskOf(range.prefix)) >>> 0;
  const network = (range.base & maskOf(range.prefix)) >>> 0;
  if (!pointToPoint && (address === network || address === broadcast)) throw unavailable();
  const other = otherNetworks(selection.interfaceName, interfaces);
  const excluded = other.subnets.filter((subnet) => subnet.prefix >= range.prefix);
  // Another adapter that claims our own address makes the route ambiguous.
  if (other.addresses.includes(address) || excluded.some((subnet) => within(address, subnet)))
    throw new Error("OWNER_OVERLAY_NETWORK_OVERLAP");
  const admits = (peer: number) =>
    within(peer, range) &&
    (pointToPoint || (peer !== network && peer !== broadcast)) &&
    !other.addresses.includes(peer) &&
    !excluded.some((subnet) => within(peer, subnet));
  return { peers: formatRange(range), key: `${selection.address}/${prefix}`, admits };
}

/** Every adapter address the Owner may name as their VPN. Selecting one enables nothing. */
export function ownerOverlayAdapters(interfaces: Interfaces = networkInterfaces()) {
  const adapters: Array<{ interfaceName: string; address: string; peers: string }> = [];
  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      try {
        const selection = { interfaceName, address: entry.address, chosen: true };
        const { peers } = chosenOverlayNetwork(selection, interfaces);
        adapters.push({ interfaceName, address: entry.address, peers });
      } catch {
        /* Public, loopback, IPv6 and ambiguous addresses are never offered. */
      }
    }
  }
  return adapters.sort(
    (a, b) => a.interfaceName.localeCompare(b.interfaceName) || a.address.localeCompare(b.address),
  );
}

/**
 * Auto-detected eligibility is exactly the classifier's: a non-internal RFC 6598
 * address on an overlay-like adapter. An Owner-chosen adapter may also use an
 * RFC 1918 address (ADR-0323). Never `0.0.0.0`, loopback or a public address.
 */
export function selectedOwnerOverlay(
  selection: OwnerOverlaySelection,
  interfaces: Interfaces = networkInterfaces(),
) {
  const port = selection.port ?? DEFAULT_OWNER_OVERLAY_PORT;
  if (selection.chosen) {
    chosenOverlayNetwork(selection, interfaces);
    return { address: selection.address, port };
  }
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
    throw new Error("OWNER_OVERLAY_UNAVAILABLE");
  return { address: selection.address, port };
}

/** A change in this value means the bound network is no longer the one that was opened. */
export function ownerOverlayAvailabilityKey(
  selection: OwnerOverlaySelection,
  interfaces: Interfaces = networkInterfaces(),
): string {
  return selection.chosen
    ? chosenOverlayNetwork(selection, interfaces).key
    : selectedOwnerOverlay(selection, interfaces).address;
}

/**
 * The local side must be the selected address. An auto-detected peer must be in the shared
 * range; a chosen adapter admits only its own network (`chosenOverlayNetwork`).
 */
export function allowsOwnerOverlayPeer(
  selection: OwnerOverlaySelection,
  local: string | undefined,
  remote: string | undefined,
  interfaces: Interfaces = networkInterfaces(),
): boolean {
  try {
    const overlay = selectedOwnerOverlay(selection, interfaces);
    const peer = remote === undefined ? null : ipv4(remote);
    if (local !== overlay.address || peer === null) return false;
    return selection.chosen
      ? chosenOverlayNetwork(selection, interfaces).admits(peer)
      : sharedAddress(peer);
  } catch {
    return false;
  }
}
