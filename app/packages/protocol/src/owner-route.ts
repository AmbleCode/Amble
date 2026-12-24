import { z } from "zod";
import { OWNER_LAN_KINDS } from "./amble-wire-names.js";
import { OwnerOverlayOfferSchema } from "./owner-overlay-offer.js";

const privateLanAddress = z
  .string()
  .max(15)
  .refine((value) => {
    if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) return false;
    const octets = value.split(".").map(Number);
    return (
      octets.every((part) => part <= 255) &&
      (octets[0] === 10 ||
        (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
        (octets[0] === 192 && octets[1] === 168))
    );
  });

/** A pinned LAN route advertised only inside an authenticated owner/developer session. */
export const AuthenticatedOwnerLanOfferSchema = z
  .object({
    kind: z.enum(OWNER_LAN_KINDS),
    serverId: z.string().min(1).max(200),
    daemonPublicKeyB64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    endpoint: z
      .object({ address: privateLanAddress, port: z.number().int().min(1).max(65535) })
      .strict(),
  })
  .strict();

export type AuthenticatedOwnerLanOffer = z.infer<typeof AuthenticatedOwnerLanOfferSchema>;

/**
 * Direct routes disclosed only inside authenticated server_info. Older clients ignore both
 * fields through the payload's passthrough; older hosts omit them. `null` withdraws a route.
 */
export const ownerRouteServerInfoFields = {
  // COMPAT(authenticatedLanOffer): added 2026-09-22.
  authenticatedLanOffer: AuthenticatedOwnerLanOfferSchema.nullable().optional(),
  // COMPAT(authenticatedOverlayOffer): added 2026-11-25 (ADR-0323). Carries a VPN address that
  // `amble.owner.ready` cannot, because older clients reject a non-100.64/10 overlay offer there.
  authenticatedOverlayOffer: OwnerOverlayOfferSchema.nullable().optional(),
};
export type OwnerRoutes = {
  [K in keyof typeof ownerRouteServerInfoFields]?: z.infer<(typeof ownerRouteServerInfoFields)[K]>;
};
