import { z } from "zod";
const key = z.string().regex(/^[A-Za-z0-9+/]{43}=$/);
const signature = z.string().regex(/^[A-Za-z0-9+/]{86}==$/);
export const IdentityOperationSchema = z.enum([
  "owner.enroll",
  "owner.account",
  "preview.enroll",
  "owner.link",
  "preview.link",
]);
export const IdentityChallengeRequestSchema = z
  .object({
    type: z.literal("amble.identity.challenge"),
    operation: IdentityOperationSchema,
    authorityDigest: signature,
    publicKey: key,
  })
  .strict();
export const IdentityChallengeSchema = IdentityChallengeRequestSchema.omit({ type: true })
  .extend({
    type: z.literal("amble.identity.challenge"),
    host: z.string().min(1).max(200),
    challenge: key,
  })
  .strict();
export const IdentityProofSchema = z.object({ signature }).strict();
// Bounded verdict for identity/admission operations. The host sends exactly one
// of these before closing; the code is the only detail the client may surface.
// A well-formed but unknown code is preserved so a newer host can add a verdict
// without the app inventing a message for it. Anything unbounded is discarded.
export const IdentityDenialCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/);
export const IdentityDeniedSchema = z
  .object({ type: z.literal("amble.identity.denied"), code: IdentityDenialCodeSchema })
  .strict();
export type IdentityChallenge = z.infer<typeof IdentityChallengeSchema>;
export type IdentityOperation = z.infer<typeof IdentityOperationSchema>;
export type IdentityDenied = z.infer<typeof IdentityDeniedSchema>;
