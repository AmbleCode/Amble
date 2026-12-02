import { z } from "zod";

const hostId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/);
const nonce = z.string().regex(/^[a-f0-9]{64}$/);
const expiry = z
  .string()
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)));
// A 32-byte canonical base64 value ends in one padding character and zero pad bits.
const daemonPublicKey = z.string().regex(/^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/);

export const AccountHostBindingContextSchema = z
  .object({
    purpose: z.literal("local-host-owner-binding"),
    hostId,
    daemonPublicKeyB64: daemonPublicKey,
    challenge: nonce,
  })
  .strict();

/** Private main-to-service receipt; never expose through a renderer account status. */
export const AccountHostProofIssuedSchema = z.object({ proof: nonce, expiresAt: expiry }).strict();
export const AccountHostProofVerifiedSchema = AccountHostBindingContextSchema.extend({
  userId: z.string().uuid(),
  sessionId: z.string().uuid(),
  expiresAt: expiry,
}).strict();

export const AccountHostChallengeRequestSchema = z.object({}).strict();
export const AccountHostBindingChallengeSchema = z
  .object({
    context: AccountHostBindingContextSchema,
    expiresAt: expiry,
  })
  .strict();
export const AccountHostBindingBindRequestSchema = z
  .object({
    context: AccountHostBindingContextSchema,
    proof: nonce,
  })
  .strict();
export const AccountHostBindingClearRequestSchema = z.object({ challenge: nonce }).strict();
export const AccountHostBindingStatusSchema = z.discriminatedUnion("phase", [
  z.object({ phase: z.enum(["unconfigured", "unbound", "unavailable"]), hostId }).strict(),
  z.object({ phase: z.literal("bound"), hostId, expiresAt: expiry }).strict(),
]);

/** Whether an account sign-out or switch still has paired devices to remove from this computer.
 * `unsaved` means a restart would forget that. */
export const AccountDeviceRemovalSchema = z.object({
  state: z.enum(["none", "pending", "unsaved"]),
});
export type AccountDeviceRemovalState = z.infer<typeof AccountDeviceRemovalSchema>["state"];

export type AccountHostBindingContext = z.infer<typeof AccountHostBindingContextSchema>;
export type AccountHostProofIssued = z.infer<typeof AccountHostProofIssuedSchema>;
export type AccountHostProofVerified = z.infer<typeof AccountHostProofVerifiedSchema>;
export type AccountHostBindingChallenge = z.infer<typeof AccountHostBindingChallengeSchema>;
export type AccountHostBindingBindRequest = z.infer<typeof AccountHostBindingBindRequestSchema>;
export type AccountHostBindingClearRequest = z.infer<typeof AccountHostBindingClearRequestSchema>;
export type AccountHostBindingStatus = z.infer<typeof AccountHostBindingStatusSchema>;
