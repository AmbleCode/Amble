import { z } from "zod";
import {
  SecureDesktopKeyDescriptorSchema,
  SecureDesktopPossessionSchema,
} from "./secure-desktop.js";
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
    type: z.literal("lyre.identity.challenge"),
    operation: IdentityOperationSchema,
    authorityDigest: signature,
    publicKey: key,
    /**
     * COMPAT(secureDesktopKey): optional secure-desktop key descriptor. It is
     * echoed in the host challenge and covered by the identity signature, so a
     * forwarder cannot substitute it; the device also proves possession.
     */
    secureDesktopKey: SecureDesktopKeyDescriptorSchema.optional(),
  })
  .strict();
export const IdentityChallengeSchema = IdentityChallengeRequestSchema.omit({ type: true })
  .extend({
    type: z.literal("lyre.identity.challenge"),
    host: z.string().min(1).max(200),
    challenge: key,
    /** Host-generated 32-byte nonce for the device's possession proof. */
    secureDesktopNonce: key.optional(),
  })
  .strict();
export const IdentityProofSchema = z
  .object({
    signature,
    /** Detached signature by the secure-desktop key over the enrollment context. */
    secureDesktopPossession: SecureDesktopPossessionSchema.optional(),
  })
  .strict();
// Bounded verdict for identity/admission operations. The host sends exactly one
// of these before closing; the code is the only detail the client may surface.
// A well-formed but unknown code is preserved so a newer host can add a verdict
// without the app inventing a message for it. Anything unbounded is discarded.
export const IdentityDenialCodeSchema = z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/);
export const IdentityDeniedSchema = z
  .object({ type: z.literal("lyre.identity.denied"), code: IdentityDenialCodeSchema })
  .strict();
export type IdentityChallenge = z.infer<typeof IdentityChallengeSchema>;
export type IdentityOperation = z.infer<typeof IdentityOperationSchema>;
export type IdentityDenied = z.infer<typeof IdentityDeniedSchema>;
