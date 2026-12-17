/**
 * App-side Wake-on-LAN contract.
 *
 * The client is the sender: a sleeping host cannot transmit, so a paired client
 * broadcasts the magic packet on its own LAN. The server feature
 * (`packages/server/src/features/host-presence/host-wake`) is the authoritative owner of the
 * target/grant shape and the packet builder; this module mirrors the small,
 * frozen subset the app validates and (for the Electron desktop bridge) builds
 * locally. Kept hand-validated to avoid a protocol change.
 */

/** Primary Wake-on-LAN UDP port. Kept for older callers; senders use WAKE_PORTS. */
export const WAKE_BROADCAST_PORT = 9;

/** Fixed small set of standard Wake-on-LAN UDP ports. */
export const WAKE_PORTS = [9, 7] as const;

/** Hard cap on how many cached adapters one wake may touch. */
export const MAX_WAKE_TARGETS = 8;

/** Limited broadcast destination, valid on every IPv4 LAN. */
export const GLOBAL_WAKE_BROADCAST = "255.255.255.255";

/** Link-local IPv6 all-nodes multicast, sent once per sending interface. */
export const IPV6_ALL_NODES_MULTICAST = "ff02::1";

/**
 * Typed denials shared by the trigger. `ACCOUNT_AUTH_REQUIRED` is the existing
 * account-owner code for a signed-out caller, reused rather than inventing a new
 * one: host wake requires a signed-in client.
 */
export type HostWakeDenialCode =
  | "ACCOUNT_AUTH_REQUIRED"
  | "WAKE_PERMISSION_DENIED"
  | "WAKE_UNAVAILABLE"
  | "WAKE_SEND_FAILED";

export interface WakeTarget {
  readonly mac: string;
  readonly broadcast: string;
  /** Host-reported LAN address for this adapter; optional for older hosts and cached grants. */
  readonly address?: string;
}

/** A grant is only issued while both the host and the client are signed in. */
export interface WakeGrant {
  readonly allowed: boolean;
  readonly targets: readonly WakeTarget[];
}

export const NO_WAKE: WakeGrant = Object.freeze({
  allowed: false,
  targets: Object.freeze([] as WakeTarget[]),
});

/** Error carrying a typed denial across the sender/trigger boundary. */
export class HostWakeError extends Error {
  readonly code: HostWakeDenialCode;

  constructor(code: HostWakeDenialCode, message: string) {
    super(message);
    this.name = "HostWakeError";
    this.code = code;
  }
}

const MAC_PATTERN = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
const ZERO_MAC_PATTERN = /^(?:00:){5}00$/i;

/** A wake adapter must be a real unicast MAC: no zero address, no multicast bit. */
export function isValidWakeMac(value: string): boolean {
  if (!MAC_PATTERN.test(value) || ZERO_MAC_PATTERN.test(value)) return false;
  return (Number.parseInt(value.slice(0, 2), 16) & 1) === 0;
}

/** Only private/link-local IPv4 addresses and broadcasts are accepted. */
export function isLocalWakeAddress(value: string): boolean {
  const parts = value.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = octets;
  if (a === undefined || b === undefined) return false;
  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** Fixed allowed destinations: private/link-local IPv4, limited broadcast, or ff02::1. */
export function isAllowedWakeDestination(value: string): boolean {
  if (value === GLOBAL_WAKE_BROADCAST) return true;
  if (value.toLowerCase() === IPV6_ALL_NODES_MULTICAST) return true;
  return isLocalWakeAddress(value);
}

function isValidWakeTarget(target: WakeTarget): boolean {
  if (!isValidWakeMac(target.mac) || !isLocalWakeAddress(target.broadcast)) return false;
  if (target.address === undefined) return true;
  return (
    typeof target.address === "string" &&
    isLocalWakeAddress(target.address) &&
    target.address !== target.broadcast
  );
}

/**
 * Build the 102-byte magic packet: six 0xFF bytes then the MAC repeated sixteen
 * times. Throws a typed `WAKE_SEND_FAILED` denial instead of accepting caller bytes.
 */
export function wakeMagicPacket(mac: string): Uint8Array {
  if (!isValidWakeMac(mac)) {
    throw new HostWakeError("WAKE_SEND_FAILED", "A valid wake adapter is required.");
  }
  const bytes = mac.split(":").map((value) => Number.parseInt(value, 16));
  const packet = new Uint8Array(6 + 16 * 6);
  packet.fill(0xff, 0, 6);
  for (let index = 0; index < 16; index++) packet.set(bytes, 6 + index * 6);
  return packet;
}

/** Keep only valid, deduplicated local targets, capped like the server owner. */
export function validWakeTargets(targets: readonly WakeTarget[] | undefined): WakeTarget[] {
  const valid: WakeTarget[] = [];
  for (const target of targets ?? []) {
    if (!target || !isValidWakeTarget(target)) continue;
    const normalized: WakeTarget =
      target.address === undefined
        ? { mac: target.mac, broadcast: target.broadcast }
        : { mac: target.mac, broadcast: target.broadcast, address: target.address };
    if (
      valid.some(
        (item) =>
          item.mac === normalized.mac &&
          item.broadcast === normalized.broadcast &&
          item.address === normalized.address,
      )
    )
      continue;
    valid.push(normalized);
    if (valid.length >= MAX_WAKE_TARGETS) break;
  }
  return valid;
}

/** Host-derived destinations for one target, plus the limited broadcast. */
export function wakeTargetDestinations(target: WakeTarget): string[] {
  const destinations: string[] = [];
  const add = (value: string) => {
    if (!isAllowedWakeDestination(value)) return;
    if (destinations.some((item) => item.toLowerCase() === value.toLowerCase())) return;
    destinations.push(value);
  };
  add(target.broadcast);
  if (target.address !== undefined) add(target.address);
  add(GLOBAL_WAKE_BROADCAST);
  return destinations;
}
