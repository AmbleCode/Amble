// The Relay server form's rules: what to show and what a save sends. Ported from getpaseo/paseo
// (Apache-2.0, github.com/getpaseo/paseo, packages/app/src/devices/relay-server-form.ts, pull
// request 15256). Modified by Amble Contributors.
import { DEFAULT_RELAY_ENDPOINT, parseRelayAddress } from "@getpaseo/protocol/relay-endpoints";
import type { DaemonRelayStatus } from "@getpaseo/protocol/messages";

export type RelayServerChoice = "default" | "custom";

export interface RelayServerDraft {
  choice: RelayServerChoice;
  address: string;
  /** Other devices reach the relay at an address different from the computer's. */
  separatePublic: boolean;
  publicAddress: string;
}

export interface RelayServerChange {
  endpoint?: string | null;
  publicEndpoint?: string | null;
}

export interface RelayServerFormState {
  /** Null when saving would change nothing or an address cannot be used. */
  change: RelayServerChange | null;
  addressError: string | null;
  publicAddressError: string | null;
  /** The URL the computer will use, or null while the address cannot be read. */
  preview: { url: string; useTls: boolean } | null;
  /** The address other devices use would move, so saved ones may need a new invite link. */
  movesPublicAddress: boolean;
}

export function relayUrl(endpoint: string, useTls: boolean): string {
  return `${useTls ? "wss" : "ws"}://${endpoint}`;
}

function usesDefaultRelay(relay: DaemonRelayStatus): boolean {
  return (
    relay.endpoint === DEFAULT_RELAY_ENDPOINT &&
    relay.useTls &&
    relay.publicEndpoint === DEFAULT_RELAY_ENDPOINT &&
    relay.publicUseTls
  );
}

function hasSeparatePublicAddress(relay: DaemonRelayStatus): boolean {
  return relay.publicEndpoint !== relay.endpoint || relay.publicUseTls !== relay.useTls;
}

/** Returning to the hosted relay resets both addresses, so both must be free to change. */
export function canChooseDefaultRelay(relay: DaemonRelayStatus): boolean {
  return !relay.endpointLockedBySource && !relay.publicEndpointLockedBySource;
}

export function openRelayServerDraft(relay: DaemonRelayStatus): RelayServerDraft {
  if (usesDefaultRelay(relay) && canChooseDefaultRelay(relay)) {
    return { choice: "default", address: "", separatePublic: false, publicAddress: "" };
  }
  const separatePublic = hasSeparatePublicAddress(relay);
  return {
    choice: "custom",
    address: relayUrl(relay.endpoint, relay.useTls),
    separatePublic,
    publicAddress: separatePublic ? relayUrl(relay.publicEndpoint, relay.publicUseTls) : "",
  };
}

interface Side {
  endpoint: string;
  useTls: boolean;
}

function readAddress(raw: string, fallbackUseTls: boolean): Side | string {
  const parsed = parseRelayAddress(raw);
  if (!parsed.ok) return parsed.error;
  return { endpoint: parsed.endpoint, useTls: parsed.impliedUseTls ?? fallbackUseTls };
}

function isSameSide(left: Side, right: Side): boolean {
  return left.endpoint === right.endpoint && left.useTls === right.useTls;
}

function evaluateDefault(relay: DaemonRelayStatus): RelayServerFormState {
  const unchanged = usesDefaultRelay(relay) || !canChooseDefaultRelay(relay);
  return {
    change: unchanged ? null : { endpoint: null },
    addressError: null,
    publicAddressError: null,
    preview: { url: relayUrl(DEFAULT_RELAY_ENDPOINT, true), useTls: true },
    movesPublicAddress:
      !unchanged &&
      !isSameSide(
        { endpoint: relay.publicEndpoint, useTls: relay.publicUseTls },
        { endpoint: DEFAULT_RELAY_ENDPOINT, useTls: true },
      ),
  };
}

export function evaluateRelayServerForm(
  relay: DaemonRelayStatus,
  draft: RelayServerDraft,
): RelayServerFormState {
  if (draft.choice === "default") return evaluateDefault(relay);

  const current: Side = { endpoint: relay.endpoint, useTls: relay.useTls };
  const currentPublic: Side = { endpoint: relay.publicEndpoint, useTls: relay.publicUseTls };
  const endpointLocked = Boolean(relay.endpointLockedBySource);
  const publicLocked = Boolean(relay.publicEndpointLockedBySource);
  const change: RelayServerChange = {};
  let addressError: string | null = null;
  let publicAddressError: string | null = null;

  let side = current;
  if (!endpointLocked) {
    const read = readAddress(draft.address, false);
    if (typeof read === "string") {
      addressError = read;
    } else {
      side = read;
      if (!isSameSide(read, current)) change.endpoint = draft.address.trim();
    }
  }

  let publicSide = publicLocked ? currentPublic : side;
  if (!publicLocked) {
    const address = draft.separatePublic ? draft.publicAddress.trim() : "";
    if (address) {
      const read = readAddress(address, side.useTls);
      if (typeof read === "string") {
        publicAddressError = read;
      } else {
        publicSide = read;
        if (!isSameSide(read, currentPublic)) change.publicEndpoint = address;
      }
    } else if (hasSeparatePublicAddress(relay) || change.endpoint !== undefined) {
      // Drop any saved override, so other devices follow the computer's address.
      change.publicEndpoint = null;
    }
  }

  const invalid = addressError !== null || publicAddressError !== null;
  return {
    change: invalid || Object.keys(change).length === 0 ? null : change,
    addressError,
    publicAddressError,
    preview: addressError ? null : { url: relayUrl(side.endpoint, side.useTls), ...side },
    movesPublicAddress: !invalid && !isSameSide(publicSide, currentPublic),
  };
}
