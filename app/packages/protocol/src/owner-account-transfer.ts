import { z } from "zod";

export const MAX_CREDENTIAL_BYTES = 65_536;
export const TransferProviderSchema = z.enum(["codex", "claude"]);
export type TransferProvider = z.infer<typeof TransferProviderSchema>;
const Id = z.string().min(1).max(200);
const Key = z.string().regex(/^[A-Za-z0-9+/]{59}=$/);
const Signature = z.string().regex(/^[A-Za-z0-9+/]{86}==$/);
export const TransferIdentitySchema = z.object({ computerId: Id, signingKey: Key }).strict();
export type TransferIdentity = z.infer<typeof TransferIdentitySchema>;
export const OfferBodySchema = z
  .object({
    version: z.literal(1),
    transferId: z.string().uuid(),
    sourceComputerId: Id,
    destinationComputerId: Id,
    sourceAccountId: Id,
    provider: TransferProviderSchema,
    localOnly: z.boolean(),
    expiresAt: z.number().int().positive().safe(),
    publicKey: Key,
  })
  .strict();
export const TransferOfferSchema = OfferBodySchema.extend({ signature: Signature }).strict();
export type OfferBody = z.infer<typeof OfferBodySchema>;
export type TransferOffer = z.infer<typeof TransferOfferSchema>;
export const TransferEnvelopeSchema = z
  .object({
    offer: TransferOfferSchema,
    publicKey: Key,
    nonce: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
    ciphertext: z
      .string()
      .min(4)
      .max(Math.ceil(MAX_CREDENTIAL_BYTES / 3) * 4)
      .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    tag: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
    signature: Signature,
  })
  .strict();
export type TransferEnvelope = z.infer<typeof TransferEnvelopeSchema>;
export const TransferAccountSchema = z
  .object({
    id: Id,
    provider: TransferProviderSchema,
    name: z.string().min(1).max(100),
    available: z.boolean(),
    reason: z.enum(["native-storage-unavailable", "not-signed-in", "unsupported-login"]).optional(),
  })
  .strict();
export type TransferAccount = z.infer<typeof TransferAccountSchema>;
const Imported = z.object({ accountId: Id, enabled: z.literal(false) }).strict();
export const TransferReceiptSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("received"), account: Imported }).strict(),
  z.object({ state: z.literal("unknown") }).strict(),
  z.object({ state: z.literal("absent") }).strict(),
]);
const Base = { type: z.literal("owner.accounts.transfer.request"), requestId: Id };
export const OwnerAccountTransferRequestSchema = z.discriminatedUnion("operation", [
  z.object({ ...Base, operation: z.literal("inspect") }).strict(),
  // Owner explicitly approves the identity observed on their other authenticated connection.
  z
    .object({
      ...Base,
      operation: z.literal("prepare"),
      source: TransferIdentitySchema,
      sourceAccountId: Id,
      provider: TransferProviderSchema,
      localOnly: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...Base,
      operation: z.literal("export"),
      destination: TransferIdentitySchema,
      offer: TransferOfferSchema,
    })
    .strict(),
  z.object({ ...Base, operation: z.literal("import"), envelope: TransferEnvelopeSchema }).strict(),
  z.object({ ...Base, operation: z.literal("reconcile"), transferId: z.string().uuid() }).strict(),
  z.object({ ...Base, operation: z.literal("receipt"), transferId: z.string().uuid() }).strict(),
  z.object({ ...Base, operation: z.literal("cancel"), transferId: z.string().uuid() }).strict(),
]);
export const OwnerAccountTransferResponseSchema = z.object({
  type: z.literal("owner.accounts.transfer.response"),
  payload: z
    .object({
      requestId: Id,
      identity: TransferIdentitySchema.optional(),
      transport: z.enum(["local", "relay"]).optional(),
      accounts: z.array(TransferAccountSchema).max(102).optional(),
      offer: TransferOfferSchema.optional(),
      envelope: TransferEnvelopeSchema.optional(),
      receipt: TransferReceiptSchema.optional(),
      cancelled: z.boolean().optional(),
      // Fixed diagnostic codes; never native errors or credential contents.
      diagnostic: z
        .enum([
          "OWNER_ACCOUNT_DENIED",
          "PROVIDER_ACCOUNT_UNSUPPORTED",
          "PROVIDER_ACCOUNT_LOGIN_FAILED",
          "PROVIDER_ACCOUNT_LIMIT",
          "PROVIDER_ACCOUNT_SAVE_FAILED",
          // Credential-moving operations are retired; sign in natively on each computer.
          "SUBSCRIPTION_TRANSFER_RETIRED",
        ])
        .optional(),
    })
    .strict(),
});
type Request = z.infer<typeof OwnerAccountTransferRequestSchema>;
export type OwnerAccountTransferInput = Request extends infer T
  ? T extends Request
    ? Omit<T, "type" | "requestId">
    : never
  : never;
export type OwnerAccountTransferResult = z.infer<
  typeof OwnerAccountTransferResponseSchema
>["payload"];
