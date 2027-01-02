import { canonicalAmbleLinkScheme } from "@getpaseo/protocol/amble-link-scheme";
import { OWNER_V1_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { parseOwnerInvitation } from "@getpaseo/protocol/connection-offer";
import {
  parseOwnerLanPin,
  ownerLanPinLink,
  OwnerLanInvitationSchema,
} from "@getpaseo/protocol/owner-lan";

const lanInvitationPrefix = "amble://owner-lan#invite=";

export function ownerLanInvitationLink(raw: unknown): string {
  const invitation = OwnerLanInvitationSchema.parse(raw);
  const bytes = new TextEncoder().encode(JSON.stringify(invitation));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return (
    lanInvitationPrefix + btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  );
}

/** Only owner-transferred QR/text establishes trust; never call on discovery data. */
export function parseOwnerLanInvitationLink(input: string) {
  const raw = canonicalAmbleLinkScheme(input);
  if (raw.length > 8192 || !raw.startsWith(lanInvitationPrefix))
    throw new Error("OWNER_INVITATION_DENIED");
  const encoded = raw.slice(lanInvitationPrefix.length).replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return OwnerLanInvitationSchema.parse(
    JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)),
  );
}

export function ownerInvitationLink(rawInvitation: string): string {
  const invitation = canonicalAmbleLinkScheme(rawInvitation);
  if (invitation.startsWith(lanInvitationPrefix))
    return ownerLanInvitationLink(parseOwnerLanInvitationLink(invitation));
  if (invitation.startsWith("amble://owner-lan#pin="))
    return ownerLanPinLink(parseOwnerLanPin(invitation));
  const { code, permissions, offer } = parseOwnerInvitation(invitation);
  const payload = {
    v: 2,
    serverId: offer.serverId,
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    relay: { endpoint: offer.relayEndpoint, useTls: offer.relayUseTls },
    enrollment: { kind: OWNER_V1_EMIT, code, permissions },
  };
  const encoded = btoa(JSON.stringify(payload))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  // Amble owns the user-facing pairing scheme. The offer payload remains the
  // shared compatible protocol so older clients can still accept links
  // that were generated before the branding cutover.
  return `amble://pair#offer=${encoded}`;
}

export function ownerInvitationCode(invitation: string): string {
  return parseOwnerInvitation(invitation).code;
}
