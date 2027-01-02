// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ConnectionOffer } from "@getpaseo/protocol/connection-offer";
import {
  findReplacedRelayKey,
  hostHasConnection,
  relayConnectionFromOffer,
  type HostProfile,
} from "@/types/host-connection";

/**
 * The question shown before a pairing link adds a host that is not saved,
 * adds or changes a route to a saved host, replaces a saved host's daemon
 * key, or, when the link was opened or scanned, replaces the access saved for a
 * host. Fingerprints are grouped daemon public keys the user can compare with
 * the one their daemon shows.
 */
type HostConfirmationQuestion = {
  serverId: string;
  /** Fingerprint of the key in the link. */
  keyFingerprint: string;
  /** For a local link this is the computer's address on the network, and `local` is set. */
  relayEndpoint: string;
  local?: true;
} & (
  | { kind: "newHost" }
  /** The saved host has no relay key yet, or the link uses its key through another relay or TLS setting. */
  | { kind: "changedConnection"; savedLabel: string }
  /** An opened or scanned link would replace this device's access to a saved host. */
  | { kind: "replaceLogin"; savedLabel: string }
  /** The saved host uses a different relay key. Approving replaces it and clears the saved password. */
  | { kind: "keyChanged"; savedLabel: string; savedKeyFingerprint: string }
);

export type HostConfirmationRequest = HostConfirmationQuestion & {
  /** Identifies this question, so an answer shown for it never answers a newer one. */
  id: number;
};

/** `external` was opened or scanned; `typed` was pasted or typed into the pairing form. */
export type LinkSource = "external" | "typed";

interface PendingConfirmation {
  request: HostConfirmationRequest;
  resolve: (approved: boolean) => void;
}

/**
 * Owns the one host confirmation the app is waiting on. The host runtime asks
 * through `confirmLink`; the view reads `getPending` and replies with `answer`.
 * A question waits until it is answered, whether or not a view is showing it.
 */
export class HostConfirmations {
  private pending: PendingConfirmation | null = null;
  private nextRequestId = 1;
  private listeners = new Set<() => void>();

  getPending(): HostConfirmationRequest | null {
    return this.pending?.request ?? null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Answers the request with `requestId`; an answer for any other request is ignored. */
  answer(requestId: number, approved: boolean): void {
    const current = this.pending;
    if (!current || current.request.id !== requestId) return;
    this.pending = null;
    this.emit();
    current.resolve(approved);
  }

  /**
   * Resolves true without asking when a pasted link matches a saved host exactly. An opened or
   * scanned one still asks, because its enrollment replaces the access saved on this device.
   */
  confirmLink(
    offer: ConnectionOffer,
    savedHosts: HostProfile[],
    source: LinkSource,
  ): Promise<boolean> {
    const question = describeLink(offer, savedHosts, source);
    if (!question) return Promise.resolve(true);
    return this.ask({ ...question, id: this.nextRequestId++ });
  }

  /**
   * A same-network link always asks. A saved local route does not keep the computer's key, so it
   * cannot be matched silently, and enrolling retires what this device holds for that computer.
   */
  confirmLocalLink(
    offer: { serverId: string; daemonPublicKeyB64: string; address: string },
    savedHosts: HostProfile[],
  ): Promise<boolean> {
    const link = {
      serverId: offer.serverId,
      keyFingerprint: formatDaemonKeyFingerprint(offer.daemonPublicKeyB64),
      relayEndpoint: offer.address,
      local: true as const,
      id: this.nextRequestId++,
    };
    const saved = savedHosts.find((host) => host.serverId === offer.serverId);
    if (!saved) return this.ask({ ...link, kind: "newHost" });
    const replaced = findReplacedRelayKey(saved.connections, offer.daemonPublicKeyB64);
    if (replaced === null)
      return this.ask({ ...link, kind: "changedConnection", savedLabel: saved.label });
    return this.ask({
      ...link,
      kind: "keyChanged",
      savedLabel: saved.label,
      savedKeyFingerprint: formatDaemonKeyFingerprint(replaced),
    });
  }

  private ask(request: HostConfirmationRequest): Promise<boolean> {
    // One question at a time: a newer one cancels the unanswered one.
    this.pending?.resolve(false);
    return new Promise<boolean>((resolve) => {
      this.pending = { request, resolve };
      this.emit();
    });
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

/** What to ask about a pairing link, or null when there is nothing to ask. */
function describeLink(
  offer: ConnectionOffer,
  savedHosts: HostProfile[],
  source: LinkSource,
): HostConfirmationQuestion | null {
  const connection = relayConnectionFromOffer(offer);
  const link = {
    serverId: offer.serverId,
    keyFingerprint: formatDaemonKeyFingerprint(connection.daemonPublicKeyB64),
    relayEndpoint: connection.relayEndpoint,
  };
  const savedHost = savedHosts.find((host) => host.serverId === offer.serverId);
  if (!savedHost) return { ...link, kind: "newHost" };
  const replacedKey = findReplacedRelayKey(savedHost.connections, connection.daemonPublicKeyB64);
  if (replacedKey !== null) {
    return {
      ...link,
      kind: "keyChanged",
      savedLabel: savedHost.label,
      savedKeyFingerprint: formatDaemonKeyFingerprint(replacedKey),
    };
  }
  if (!hostHasConnection(savedHost, connection)) {
    return { ...link, kind: "changedConnection", savedLabel: savedHost.label };
  }
  if (source === "external" && offer.enrollment) {
    return { ...link, kind: "replaceLogin", savedLabel: savedHost.label };
  }
  return null;
}

/**
 * Shows the whole key material (not a re-hash, not an abbreviation) in groups
 * of four. Amble keeps this stricter than a first-and-last-8 form: two
 * keys that share both ends must not look the same on a safety prompt.
 */
function formatDaemonKeyFingerprint(daemonPublicKeyB64: string): string {
  const normalized = daemonPublicKeyB64.replace(/[^A-Za-z0-9]/g, "");
  return normalized.replace(/(.{4})/g, "$1 ").trim();
}

/** Declining review leaves pairing input intact and is not a connection failure. */
export function isHostLinkCancelled(error: unknown): boolean {
  return error instanceof Error && error.message === "PAIRING_CANCELLED";
}
