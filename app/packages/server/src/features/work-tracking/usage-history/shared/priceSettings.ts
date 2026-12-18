// Adapted from matchy233/paseo-token-tally (MIT, Copyright (c) 2026 Matchy).
// Source: shared/priceSettings.ts, ported from T3 Code (MIT, Copyright (c) 2026 T3 Tools Inc.)
// packages/contracts/src/settings.ts. Amble keeps the same record shape without the plugin settings RPC.
import { z } from "zod";

const TokenPrice = z.number().finite().nonnegative();
const ModelId = z.string().trim().min(1);

/** USD per million tokens. Omitted cache rates use the input rate. */
export const ModelPriceOverride = z.object({
  inputCostPerMillionTokens: TokenPrice,
  outputCostPerMillionTokens: TokenPrice,
  cacheReadCostPerMillionTokens: TokenPrice.optional(),
  cacheWriteCostPerMillionTokens: TokenPrice.optional(),
});
export type ModelPriceOverride = z.infer<typeof ModelPriceOverride>;

export const PriceSettings = z.object({
  /** Exact model IDs, applied to past and future usage on this machine. */
  priceOverrides: z.record(ModelId, ModelPriceOverride).default({}),
  /** Model ID to the model its usage counts as; the mapped model is priced and reported as its target. */
  modelAliases: z.record(ModelId, ModelId).default({}),
});
export type PriceSettings = z.infer<typeof PriceSettings>;
