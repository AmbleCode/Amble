import { canonicalAmbleLinkScheme } from "@getpaseo/protocol/amble-link-scheme";
import { parseOwnerLanPin } from "@getpaseo/protocol/owner-lan";
import {
  ConnectionOfferSchema,
  ownerInvitationFromConnectionOffer,
} from "@getpaseo/protocol/connection-offer";
import { decodeOfferFragmentPayload } from "@/utils/daemon-endpoints";
import { parseOwnerLanInvitationLink } from "@/features/remote-routes/remote-access";

// Onboarding pairs the owner's phone. Other invitation kinds remain in Settings;
// they must never be interpreted as permission to enroll an owner here.
export function readOwnerPairingInput(raw: string, expectedEndpoint: string | null = null) {
  const value = canonicalAmbleLinkScheme(raw.trim());
  if (value.length > 8192) throw new Error("OWNER_INVITATION_DENIED");
  if (value.startsWith("amble://owner-lan#invite=")) {
    const invitation = parseOwnerLanInvitationLink(value);
    const endpoint = `${invitation.offer.endpoint.address}:${invitation.offer.endpoint.port}`;
    if (expectedEndpoint && endpoint !== expectedEndpoint) throw new Error("OWNER_IDENTITY_DENIED");
    return { kind: "invitation" as const, invitation, serverId: invitation.offer.serverId };
  }
  if (value.startsWith("amble://owner-lan#pin=") || value.startsWith("{")) {
    const pin = parseOwnerLanPin(value);
    const endpoint = `${pin.endpoint.address}:${pin.endpoint.port}`;
    if (expectedEndpoint && endpoint !== expectedEndpoint) throw new Error("OWNER_IDENTITY_DENIED");
    return { kind: "pin" as const, value, endpoint, serverId: pin.serverId };
  }
  const marker = "#offer=";
  const position = value.indexOf(marker);
  if (position < 0) throw new Error("OWNER_INVITATION_DENIED");
  const offer = ConnectionOfferSchema.parse(
    decodeOfferFragmentPayload(value.slice(position + marker.length)),
  );
  ownerInvitationFromConnectionOffer(offer);
  if (expectedEndpoint) throw new Error("OWNER_IDENTITY_DENIED");
  return { kind: "offer" as const, value, serverId: offer.serverId };
}
