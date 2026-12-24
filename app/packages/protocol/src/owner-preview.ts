import { z } from "zod";
import { PreviewOfferSchema, PreviewDenialSchema } from "./client-preview.js";

/** Authenticated routing metadata only: no preview grant or lease is issued. */
export const OwnerPreviewRequestSchema = z
  .object({
    type: z.literal("amble.owner.preview-offer"),
    credential: z.string().min(1).max(128),
    /**
     * COMPAT(previewOverlayDirect): a capable client asks for an owner-overlay direct
     * endpoint. Older hosts keep their strict schema and never see this because the
     * client sends it only when the host advertises `features.previewOverlayDirect`.
     */
    overlayDirect: z.literal(true).optional(),
  })
  .strict();
export const OwnerPreviewResponseSchema = z
  .object({
    type: z.literal("amble.owner.preview-offer"),
    offer: PreviewOfferSchema,
  })
  .strict();
export const OwnerPreviewUnavailableSchema = z
  .object({
    type: z.literal("amble.owner.preview-unavailable"),
    code: z.literal("PREVIEW_ACCESS_UNAVAILABLE"),
  })
  .strict();
export function pinnedOwnerPreviewOffer(
  response: unknown,
  identity: { serverId: string; daemonPublicKeyB64: string },
) {
  if (OwnerPreviewUnavailableSchema.safeParse(response).success)
    throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  const denial = PreviewDenialSchema.safeParse(response);
  if (denial.success) throw new Error(denial.data.code);
  const parsed = OwnerPreviewResponseSchema.safeParse(response);
  if (!parsed.success) throw new Error("OWNER_IDENTITY_DENIED");
  const { offer } = parsed.data;
  if (
    offer.serverId !== identity.serverId ||
    offer.daemonPublicKeyB64 !== identity.daemonPublicKeyB64
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  return offer;
}
