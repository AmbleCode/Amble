import { z } from "zod";
import { OWNER_NEARBY_KINDS, OWNER_NEARBY_EMIT } from "./lyre-wire-names.js";
import { OwnerLanOfferSchema, type OwnerLanOffer } from "./owner-lan.js";
import { RemotePermissionsSchema } from "./remote-access.js";

export const OWNER_NEARBY_START = "/api/owner-lan/pair/start";
export const OWNER_NEARBY_REQUEST = "/api/owner-lan/pair/request";
export const OWNER_NEARBY_FINISH = "/api/owner-lan/pair/finish";
export const OwnerNearbyClientInfoSchema = z
  .object({
    name: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[\p{L}\p{N} ._'’()-]+$/u),
    platform: z.enum(["ios", "android", "macos", "windows", "linux", "unknown"]),
  })
  .strict();
export type OwnerNearbyClientInfo = z.infer<typeof OwnerNearbyClientInfoSchema>;
export const OwnerNearbyRequestNoticeSchema = z
  .object({
    id: z.string().uuid(),
    client: OwnerNearbyClientInfoSchema.optional(),
    address: z
      .string()
      .max(45)
      .regex(/^[0-9a-fA-F:.]+$/)
      .optional(),
  })
  .strict();
export const OwnerNearbyStateSchema = z
  .object({
    requested: z.boolean(),
    requests: z.array(OwnerNearbyRequestNoticeSchema).max(3).optional(),
  })
  .strict();
export type OwnerNearbyState = z.infer<typeof OwnerNearbyStateSchema>;
const hex = (length: number) =>
  z
    .string()
    .length(length)
    .regex(/^[0-9a-f]+$/);
export const OwnerNearbyChallengeSchema = z
  .object({
    kind: z.enum(OWNER_NEARBY_KINDS),
    session: hex(32),
    salt: hex(64),
    B: hex(768),
    offer: OwnerLanOfferSchema,
    permissions: RemotePermissionsSchema,
  })
  .strict();
export const OwnerNearbyProofSchema = z
  .object({ session: hex(32), A: hex(768), M1: hex(128) })
  .strict();
export const OwnerNearbyResultSchema = z.object({ M2: hex(128) }).strict();
export function ownerNearbyContext(
  offer: OwnerLanOffer,
  permissions: string[],
  /** The challenge `kind` the peer sent; the SRP context binds that exact spelling. */
  label: (typeof OWNER_NEARBY_KINDS)[number] = OWNER_NEARBY_EMIT,
) {
  return JSON.stringify([
    label,
    OwnerLanOfferSchema.parse(offer),
    [...permissions].sort(),
  ]);
}
