import { OWNER_LAN_ENROLLMENT_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { parseOwnerLanPin, OwnerLanInvitationSchema } from "@getpaseo/protocol/owner-lan";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { normalizePairingCode } from "./pairing-code";

/** pinText must come from the host's QR or a deliberate out-of-band copy, never discovery. */
export function prepareOwnerLanInvitation(endpoint: string, pinText: string, rawCode: string) {
  const offer = parseOwnerLanPin(pinText);
  if (`${offer.endpoint.address}:${offer.endpoint.port}` !== endpoint)
    throw new Error(
      "OWNER_IDENTITY_DENIED · The verified host address does not match this connection.",
    );
  return OwnerLanInvitationSchema.parse({
    kind: OWNER_LAN_ENROLLMENT_EMIT,
    offer,
    code: normalizePairingCode(rawCode),
    permissions: [...FULL_ACCESS_PERMISSIONS],
  });
}
