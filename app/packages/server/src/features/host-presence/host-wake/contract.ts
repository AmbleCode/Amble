/**
 * Wake-on-LAN wire contract owned by the host-wake feature.
 *
 * The legacy desktop host and the mobile client each carried a private copy of this
 * shape (desktop `wake-policy.ts`, mobile `wake-host.ts`, root `@originai/protocol`).
 * This feature owns the authoritative shape; the client feature
 * (`packages/app/src/features/host-presence/host-wake`) mirrors the frozen subset it validates and
 * sends. The host is only the online sync owner: it issues the grant and its adapters,
 * and never sends, because a sleeping host cannot transmit. The denial codes are the
 * frozen strings legacy clients already display, plus the reused account-owner
 * `ACCOUNT_AUTH_REQUIRED` for a signed-out caller.
 */

/** UDP port the magic packet is broadcast to. Wake-on-LAN ignores other ports by convention. */
export const WAKE_BROADCAST_PORT = 9;

/** Hard cap on how many local adapters one granted wake may touch. */
export const MAX_WAKE_TARGETS = 8;

/**
 * Typed denials shared with the app trigger. `ACCOUNT_AUTH_REQUIRED` reuses the
 * existing account-owner code for a signed-out caller: the host itself must be
 * signed in for a grant to exist.
 */
export type HostWakeDenialCode =
  | "ACCOUNT_AUTH_REQUIRED"
  | "WAKE_PERMISSION_DENIED"
  | "WAKE_UNAVAILABLE"
  | "WAKE_SEND_FAILED";

export interface WakeTarget {
  readonly mac: string;
  readonly broadcast: string;
  /** Host-reported LAN address for this adapter. Optional for older hosts and cached grants. */
  readonly address?: string;
}

export interface WakeGrant {
  readonly allowed: boolean;
  readonly targets: readonly WakeTarget[];
}

export const NO_WAKE: WakeGrant = Object.freeze({
  allowed: false,
  targets: Object.freeze([] as WakeTarget[]),
});

/**
 * The online sync result. A grant is issued only while the host is signed in and
 * the device is allowed; the client caches it and later broadcasts from its own
 * LAN. The server never sends while the host is asleep.
 */
export type HostWakeGrantResult =
  | { readonly ok: true; readonly grant: WakeGrant }
  | { readonly ok: false; readonly code: HostWakeDenialCode };

/**
 * Host sign-in authority. Wired to the existing account host binding
 * (`account-access` `createAccountHostBinding().currentBinding() !== null`);
 * the wake feature never keeps its own account state.
 */
export interface HostWakeHostAccount {
  signedIn(): boolean;
}

/** Error carrying a typed denial across the feature boundary. */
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

/** Only private/link-local IPv4 broadcast addresses are accepted. */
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

/**
 * Build the 102-byte magic packet: six 0xFF bytes then the MAC repeated sixteen times.
 * Throw a typed `WAKE_SEND_FAILED` denial instead of accepting caller-supplied bytes.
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
