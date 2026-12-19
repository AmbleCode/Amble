// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import { z } from "zod";
import {
  isValidBase32,
  TOTP_MAX_PERIOD_SECONDS,
  TOTP_MAX_SECRET_LENGTH,
  TOTP_MIN_PERIOD_SECONDS,
} from "./totp.js";

export const CREDENTIAL_ID_MAX_LENGTH = 128;
export const CREDENTIAL_LABEL_MAX_LENGTH = 200;
export const CREDENTIAL_BOT_ID_MAX_LENGTH = 128;
export const CREDENTIAL_BOT_IDS_MAX = 64;
export const API_KEY_SECRET_MAX_LENGTH = 8192;
export const TOTP_ISSUER_MAX_LENGTH = 200;
export const TOTP_ACCOUNT_MAX_LENGTH = 200;
export const CARDHOLDER_MAX_LENGTH = 200;
export const CARD_NUMBER_MAX_LENGTH = 32;
export const CARD_EXPIRY_YEAR_MIN = 2000;
export const CARD_EXPIRY_YEAR_MAX = 2100;

export const CREDENTIAL_KINDS = ["api-key", "totp", "card"] as const;
export type CredentialKind = (typeof CREDENTIAL_KINDS)[number];
export type CredentialBotIds = "all" | string[];

export const CredentialIdSchema = z
  .string()
  .min(1)
  .max(CREDENTIAL_ID_MAX_LENGTH)
  .refine((value) => value.trim().length > 0 && !/[\p{Cc}]/u.test(value), {
    message: "Credential id contains invalid characters.",
  });
export const CredentialLabelSchema = z.string().min(1).max(CREDENTIAL_LABEL_MAX_LENGTH);
export const CredentialBotIdSchema = z.string().min(1).max(CREDENTIAL_BOT_ID_MAX_LENGTH);
export const CredentialBotIdsSchema = z.union([
  z.literal("all"),
  z.array(CredentialBotIdSchema).max(CREDENTIAL_BOT_IDS_MAX),
]);
export const IsoTimestampSchema = z.string().datetime();

const credentialCommonFields = {
  id: CredentialIdSchema,
  label: CredentialLabelSchema,
  botIds: CredentialBotIdsSchema,
  askFirst: z.boolean(),
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
} as const;

export const TotpSecretSchema = z
  .string()
  .min(1)
  .max(TOTP_MAX_SECRET_LENGTH)
  .refine(isValidBase32, { message: "TOTP secret must be valid base32." });
export const TotpDigitsSchema = z.union([z.literal(6), z.literal(8)]);
export const TotpPeriodSchema = z
  .number()
  .int()
  .min(TOTP_MIN_PERIOD_SECONDS)
  .max(TOTP_MAX_PERIOD_SECONDS);

export const CardNumberSchema = z
  .string()
  .min(12)
  .max(CARD_NUMBER_MAX_LENGTH)
  .refine((value) => /^\d{12,19}$/.test(value.replace(/[\s-]/g, "")), {
    message: "Card number must contain 12 to 19 digits.",
  });
export const CardExpiryMonthSchema = z.number().int().min(1).max(12);
export const CardExpiryYearSchema = z
  .number()
  .int()
  .min(CARD_EXPIRY_YEAR_MIN)
  .max(CARD_EXPIRY_YEAR_MAX);
export const CardCvvSchema = z
  .string()
  .regex(/^\d{3,4}$/, { message: "CVV must be 3 or 4 digits." });

export const ApiKeyCredentialSchema = z
  .object({
    ...credentialCommonFields,
    kind: z.literal("api-key"),
    secret: z.string().min(1).max(API_KEY_SECRET_MAX_LENGTH),
  })
  .strict();

export const TotpCredentialSchema = z
  .object({
    ...credentialCommonFields,
    kind: z.literal("totp"),
    secretBase32: TotpSecretSchema,
    digits: TotpDigitsSchema.default(6),
    period: TotpPeriodSchema.default(30),
    issuer: z.string().min(1).max(TOTP_ISSUER_MAX_LENGTH).optional(),
    account: z.string().min(1).max(TOTP_ACCOUNT_MAX_LENGTH).optional(),
  })
  .strict();

export const CardCredentialSchema = z
  .object({
    ...credentialCommonFields,
    kind: z.literal("card"),
    cardholder: z.string().min(1).max(CARDHOLDER_MAX_LENGTH),
    number: CardNumberSchema,
    expiryMonth: CardExpiryMonthSchema,
    expiryYear: CardExpiryYearSchema,
    cvv: CardCvvSchema.optional(),
  })
  .strict();

export const CredentialSchema = z.discriminatedUnion("kind", [
  ApiKeyCredentialSchema,
  TotpCredentialSchema,
  CardCredentialSchema,
]);

const draftCommonFields = {
  id: CredentialIdSchema.optional(),
  label: CredentialLabelSchema,
  botIds: CredentialBotIdsSchema,
  askFirst: z.boolean().optional(),
  createdAt: IsoTimestampSchema.optional(),
  updatedAt: IsoTimestampSchema.optional(),
} as const;

export const ApiKeyCredentialDraftSchema = z
  .object({
    ...draftCommonFields,
    kind: z.literal("api-key"),
    secret: z.string().min(1).max(API_KEY_SECRET_MAX_LENGTH),
  })
  .strict();

export const TotpCredentialDraftSchema = z
  .object({
    ...draftCommonFields,
    kind: z.literal("totp"),
    secretBase32: TotpSecretSchema,
    digits: TotpDigitsSchema.default(6),
    period: TotpPeriodSchema.default(30),
    issuer: z.string().min(1).max(TOTP_ISSUER_MAX_LENGTH).optional(),
    account: z.string().min(1).max(TOTP_ACCOUNT_MAX_LENGTH).optional(),
  })
  .strict();

export const CardCredentialDraftSchema = z
  .object({
    ...draftCommonFields,
    kind: z.literal("card"),
    cardholder: z.string().min(1).max(CARDHOLDER_MAX_LENGTH),
    number: CardNumberSchema,
    expiryMonth: CardExpiryMonthSchema,
    expiryYear: CardExpiryYearSchema,
    cvv: CardCvvSchema.optional(),
  })
  .strict();

export const CredentialDraftSchema = z.discriminatedUnion("kind", [
  ApiKeyCredentialDraftSchema,
  TotpCredentialDraftSchema,
  CardCredentialDraftSchema,
]);

export type ApiKeyCredential = z.infer<typeof ApiKeyCredentialSchema>;
export type TotpCredential = z.infer<typeof TotpCredentialSchema>;
export type CardCredential = z.infer<typeof CardCredentialSchema>;
export type Credential = z.infer<typeof CredentialSchema>;
export type CredentialDraft = z.input<typeof CredentialDraftSchema>;
export type ParsedCredentialDraft = z.infer<typeof CredentialDraftSchema>;

export const CredentialSummarySchema = z
  .object({
    id: CredentialIdSchema,
    label: CredentialLabelSchema,
    kind: z.enum(["api-key", "totp", "card"]),
    botIds: CredentialBotIdsSchema,
    askFirst: z.boolean(),
    createdAt: IsoTimestampSchema,
    updatedAt: IsoTimestampSchema,
  })
  .strict();

export type CredentialSummary = z.infer<typeof CredentialSummarySchema>;

/** Public metadata only: never copies secret or display-only secret fields. */
export function toCredentialSummary(record: Credential): CredentialSummary {
  return {
    id: record.id,
    label: record.label,
    kind: record.kind,
    botIds: record.botIds === "all" ? "all" : [...record.botIds],
    askFirst: record.askFirst,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
