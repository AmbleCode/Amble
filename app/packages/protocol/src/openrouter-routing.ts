// OpenRouter provider routing, adapted from Hermes Agent (MIT, Copyright (c) 2025 Nous Research):
// `apps/docs/content/en/user-guide/features/provider-routing.md` shapes and per-model overrides.
// Pi accepts the same object as `compat.openRouterRouting` in models.json.
import { z } from "zod";

export const OPENROUTER_ROUTING_ENV = "AMBLE_OPENROUTER_ROUTING";

export const OpenRouterSortSchema = z.union([
  z.enum(["price", "throughput", "latency"]),
  z.object({
    by: z.enum(["price", "throughput", "latency"]),
    partition: z.enum(["model", "none"]).optional(),
  }),
]);

export const OpenRouterProviderNameListSchema = z.array(z.string().trim().min(1).max(120)).max(64);

export const OpenRouterRoutingSchema = z
  .object({
    sort: OpenRouterSortSchema.optional(),
    only: OpenRouterProviderNameListSchema.optional(),
    ignore: OpenRouterProviderNameListSchema.optional(),
    order: OpenRouterProviderNameListSchema.optional(),
    require_parameters: z.boolean().optional(),
    data_collection: z.enum(["allow", "deny"]).optional(),
    allow_fallbacks: z.boolean().optional(),
  })
  .strip();

export const OpenRouterRoutingConfigSchema = OpenRouterRoutingSchema.extend({
  /** Per-model overrides keyed by model id, with or without a leading `openrouter/`. */
  models: z
    .record(z.string().trim().min(1).max(240), OpenRouterRoutingSchema)
    .refine((value) => Object.keys(value).length <= 100, "Too many per-model OpenRouter routes")
    .optional(),
}).strip();

export type OpenRouterRouting = z.infer<typeof OpenRouterRoutingSchema>;
export type OpenRouterRoutingConfig = z.infer<typeof OpenRouterRoutingConfigSchema>;

function normalizeProviderList(list: string[] | undefined): string[] | undefined {
  if (!list) return undefined;
  const unique = [...new Set(list.map((name) => name.trim()).filter(Boolean))];
  return unique.length > 0 ? unique : undefined;
}

export function normalizeOpenRouterRouting(routing: OpenRouterRouting): OpenRouterRouting {
  return {
    ...(routing.sort !== undefined ? { sort: routing.sort } : {}),
    ...(routing.only ? { only: normalizeProviderList(routing.only) } : {}),
    ...(routing.ignore ? { ignore: normalizeProviderList(routing.ignore) } : {}),
    ...(routing.order ? { order: normalizeProviderList(routing.order) } : {}),
    ...(routing.require_parameters !== undefined
      ? { require_parameters: routing.require_parameters }
      : {}),
    ...(routing.data_collection !== undefined ? { data_collection: routing.data_collection } : {}),
    ...(routing.allow_fallbacks !== undefined ? { allow_fallbacks: routing.allow_fallbacks } : {}),
  };
}

function normalizeModelKey(model: string): string {
  const trimmed = model.trim();
  return trimmed.startsWith("openrouter/") ? trimmed.slice("openrouter/".length) : trimmed;
}

export function normalizeOpenRouterRoutingConfig(
  config: OpenRouterRoutingConfig,
): OpenRouterRoutingConfig {
  const base = normalizeOpenRouterRouting(config);
  const models: Record<string, OpenRouterRouting> = {};
  for (const [model, routing] of Object.entries(config.models ?? {})) {
    const key = normalizeModelKey(model);
    if (!key) continue;
    models[key] = normalizeOpenRouterRouting(routing);
  }
  return {
    ...base,
    ...(Object.keys(models).length > 0 ? { models } : {}),
  };
}

/** Builds the `models.json` provider patch Pi reads for OpenRouter routing. */
export function buildPiOpenRouterModelsConfig(
  config: OpenRouterRoutingConfig,
): { providers: { openrouter: Record<string, unknown> } } | null {
  const normalized = normalizeOpenRouterRoutingConfig(config);
  const { models, ...base } = normalized;
  if (Object.keys(base).length === 0 && (!models || Object.keys(models).length === 0)) return null;
  const modelOverrides = Object.fromEntries(
    Object.entries(models ?? {}).map(([model, routing]) => [
      model,
      {
        compat: {
          openRouterRouting: { ...base, ...routing },
        },
      },
    ]),
  );
  return {
    providers: {
      openrouter: {
        ...(Object.keys(base).length > 0 ? { compat: { openRouterRouting: base } } : {}),
        ...(Object.keys(modelOverrides).length > 0 ? { modelOverrides } : {}),
      },
    },
  };
}
