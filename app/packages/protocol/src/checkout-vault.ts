// Saved checkout cards and delivery addresses (Amble-owned). Summaries never contain a full card
// number, expiry secret or CVV; the CVV is never stored at all.
import { z } from "zod";

export const CheckoutVaultListRequestMessageSchema = z.object({
  type: z.literal("checkout_vault.list.request"),
  requestId: z.string(),
});

export const CheckoutVaultForgetRequestMessageSchema = z.object({
  type: z.literal("checkout_vault.forget.request"),
  requestId: z.string(),
  kind: z.enum(["card", "address"]),
  id: z.string().min(1).max(64),
});

export const SavedCardSummarySchema = z
  .object({
    id: z.string(),
    label: z.string(),
    brand: z.string(),
    holder: z.string(),
    last4: z.string(),
    expMonth: z.number().int().min(1).max(12),
    expYear: z.number().int().min(2000).max(2100),
    savedAt: z.string(),
  })
  .strict();

export const SavedAddressSummarySchema = z
  .object({
    id: z.string(),
    label: z.string(),
    name: z.string(),
    line1: z.string(),
    line2: z.string().optional(),
    city: z.string(),
    region: z.string().optional(),
    postalCode: z.string(),
    country: z.string(),
    savedAt: z.string(),
  })
  .strict();

const PayloadSchema = z
  .object({
    requestId: z.string(),
    cards: z.array(SavedCardSummarySchema),
    addresses: z.array(SavedAddressSummarySchema),
  })
  .strict();

export const CheckoutVaultListResponseMessageSchema = z.object({
  type: z.literal("checkout_vault.list.response"),
  payload: PayloadSchema,
});

export const CheckoutVaultForgetResponseMessageSchema = z.object({
  type: z.literal("checkout_vault.forget.response"),
  payload: PayloadSchema,
});
