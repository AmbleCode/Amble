import { z } from "zod";
import { OWNER_OVERLAY_KINDS } from "./amble-wire-names.js";

// A leaf module: `remote-access.ts` and `owner-route.ts` both need these, and importing
// them from either one would make the two files depend on each other.

function ipv4Octets(value: string): number[] | null {
  if (!/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) return null;
  const octets = value.split(".").map(Number);
  return octets.every((part) => part <= 255) ? octets : null;
}

/**
 * RFC 6598 (100.64.0.0/10). Releases before ADR-0323 parse an overlay offer only in this range,
 * so a host or client must not hand them any other overlay address.
 */
export function isSharedRangeOverlayAddress(value: string): boolean {
  const octets = ipv4Octets(value);
  return !!octets && octets[0] === 100 && octets[1]! >= 64 && octets[1]! <= 127;
}

/** RFC 6598 or RFC 1918 (ADR-0323: an owner-chosen VPN adapter). Never public or loopback. */
const overlayAddress = z
  .string()
  .max(15)
  .refine((value) => {
    const octets = ipv4Octets(value);
    if (!octets) return false;
    return (
      isSharedRangeOverlayAddress(value) ||
      octets[0] === 10 ||
      (octets[0] === 172 && octets[1]! >= 16 && octets[1]! <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    );
  });

/**
 * A direct route learned only over an authenticated owner channel. Overlay
 * enrollment is out of scope: this offer is never transferred by QR, discovery
 * or typed entry, and it grants no authority the saved pairing did not already
 * hold.
 */
export const OwnerOverlayOfferSchema = z
  .object({
    kind: z.enum(OWNER_OVERLAY_KINDS),
    serverId: z.string().min(1).max(200),
    daemonPublicKeyB64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/),
    endpoint: z
      .object({ address: overlayAddress, port: z.number().int().min(1).max(65535) })
      .strict(),
  })
  .strict();
export type OwnerOverlayOffer = z.infer<typeof OwnerOverlayOfferSchema>;
