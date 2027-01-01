import { Buffer } from "buffer";
import { OwnerInvitationSchema, type OwnerInvitation } from "@getpaseo/protocol/remote-access";
import { ConnectionOfferSchema } from "@getpaseo/protocol/connection-offer";

/** Passed only to the existing explicit pairing form; never saved or logged. */
export function cloudOwnerPairingUrl(input: OwnerInvitation): string {
  const invitation = OwnerInvitationSchema.parse(input);
  const offer = ConnectionOfferSchema.parse({
    v: 2,
    serverId: invitation.offer.serverId,
    daemonPublicKeyB64: invitation.offer.daemonPublicKeyB64,
    relay: { endpoint: invitation.offer.relayEndpoint, useTls: invitation.offer.relayUseTls },
    enrollment: {
      kind: invitation.kind,
      code: invitation.code,
      permissions: invitation.permissions,
    },
  });
  return `amble://pair#offer=${Buffer.from(JSON.stringify(offer), "utf8").toString("base64url")}`;
}
