// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { OWNER_V1_KINDS } from "./lyre-wire-names.js";
import { z } from "zod";
import { decodeOfferFragmentPayload } from "./connection-offer-wire.js";
import { shouldUseTlsForDefaultHostedRelay } from "./daemon-endpoints.js";
import {
  OwnerInvitationSchema,
  RemotePermissionsSchema,
  type OwnerInvitation,
} from "./remote-access.js";
// Amble parses offers with the schema below so an Owner enrollment is validated and kept;
// the zero-Zod wire parser drops it.
export { decodeOfferFragmentPayload };

/**
 * Relay-only pairing offer.
 *
 * `serverId` is a stable daemon identifier scoped to `PASEO_HOME`, and is also
 * used as the relay session identifier.
 */
export const ConnectionOfferV2Schema = z.object({
  v: z.literal(2),
  serverId: z.string().min(1),
  daemonPublicKeyB64: z.string().min(1),
  relay: z.object({
    endpoint: z.string().min(1),
    useTls: z.boolean().optional(),
  }),
  // COMPAT(relayProtectedSecurity): added in v0.13.0. Present when the daemon requires
  // protected endpoint security; clients pin it before their first handshake.
  minimumSecurityMode: z.literal("protected").optional(),
  enrollment: z
    .object({
      kind: z.enum(OWNER_V1_KINDS),
      code: z.preprocess(
        (value) => (typeof value === "number" && Number.isInteger(value) ? String(value) : value),
        z.string().min(1).max(128),
      ),
      permissions: RemotePermissionsSchema,
    })
    .strict()
    .optional(),
});

export const ConnectionOfferSchema = ConnectionOfferV2Schema;
export type ConnectionOfferV2 = z.infer<typeof ConnectionOfferV2Schema>;
export type ConnectionOffer = ConnectionOfferV2;

export function ownerInvitationFromConnectionOffer(offer: ConnectionOffer): OwnerInvitation {
  if (!offer.enrollment) throw new Error("OWNER_HOST_UPDATE_REQUIRED");
  return OwnerInvitationSchema.parse({
    ...offer.enrollment,
    offer: {
      serverId: offer.serverId,
      daemonPublicKeyB64: offer.daemonPublicKeyB64,
      relayEndpoint: offer.relay.endpoint,
      relayUseTls: offer.relay.useTls ?? shouldUseTlsForDefaultHostedRelay(offer.relay.endpoint),
    },
  });
}

export function parseOwnerInvitation(input: string): OwnerInvitation {
  if (input.length > 4096) throw new Error("OWNER_INVITATION_INVALID");
  const value = input.trim();
  if (value.startsWith("{")) return OwnerInvitationSchema.parse(JSON.parse(value));
  const offer = parseConnectionOfferFromUrl(value);
  if (!offer) throw new Error("OWNER_INVITATION_INVALID");
  return ownerInvitationFromConnectionOffer(offer);
}

const OFFER_FRAGMENT_PREFIX = "#offer=";

function extractOfferFragmentEncoded(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const fragmentIndex = trimmed.indexOf(OFFER_FRAGMENT_PREFIX);
  if (fragmentIndex === -1) return null;
  const encoded = trimmed.slice(fragmentIndex + OFFER_FRAGMENT_PREFIX.length).trim();
  return encoded.length > 0 ? encoded : null;
}

/**
 * Parse a pairing-offer URL of the form `https://app.amblecode.com/#offer=<base64url>`.
 *
 * Returns `null` if the input has no `#offer=` fragment. Throws if the fragment
 * exists but the payload is malformed or fails schema validation.
 */
export function parseConnectionOfferFromUrl(input: string): ConnectionOffer | null {
  const encoded = extractOfferFragmentEncoded(input);
  if (!encoded) return null;
  const payload = decodeOfferFragmentPayload(encoded);
  return ConnectionOfferSchema.parse(payload);
}
