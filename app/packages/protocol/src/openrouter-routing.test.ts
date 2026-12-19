import { describe, expect, it } from "vitest";
import {
  OpenRouterRoutingConfigSchema,
  buildPiOpenRouterModelsConfig,
  normalizeOpenRouterRoutingConfig,
} from "./openrouter-routing";

describe("OpenRouter provider routing", () => {
  it("validates and normalizes provider lists and sort", () => {
    const parsed = OpenRouterRoutingConfigSchema.parse({
      sort: { by: "price", partition: "model" },
      only: [" anthropic ", "anthropic", "amazon-bedrock"],
      ignore: ["friendli"],
      order: ["anthropic", "amazon-bedrock"],
      require_parameters: true,
      data_collection: "deny",
      allow_fallbacks: false,
      models: {
        "openrouter/anthropic/claude-sonnet-4.5": {
          data_collection: "deny",
          only: ["amazon-bedrock"],
        },
        "google/gemini-2.5-pro": { sort: "latency" },
      },
    });
    expect(normalizeOpenRouterRoutingConfig(parsed)).toEqual({
      sort: { by: "price", partition: "model" },
      only: ["anthropic", "amazon-bedrock"],
      ignore: ["friendli"],
      order: ["anthropic", "amazon-bedrock"],
      require_parameters: true,
      data_collection: "deny",
      allow_fallbacks: false,
      models: {
        "anthropic/claude-sonnet-4.5": { data_collection: "deny", only: ["amazon-bedrock"] },
        "google/gemini-2.5-pro": { sort: "latency" },
      },
    });
  });

  it("rejects malformed routing values", () => {
    expect(() => OpenRouterRoutingConfigSchema.parse({ sort: "cheapest" })).toThrow();
    expect(() => OpenRouterRoutingConfigSchema.parse({ data_collection: "maybe" })).toThrow();
    expect(() => OpenRouterRoutingConfigSchema.parse({ only: [""] })).toThrow();
  });

  it("builds Pi models.json provider compat with merged per-model overrides", () => {
    const config = OpenRouterRoutingConfigSchema.parse({
      sort: "price",
      data_collection: "deny",
      models: {
        "anthropic/claude-sonnet-4.5": { only: ["amazon-bedrock"], require_parameters: true },
      },
    });
    expect(buildPiOpenRouterModelsConfig(config)).toEqual({
      providers: {
        openrouter: {
          compat: { openRouterRouting: { sort: "price", data_collection: "deny" } },
          modelOverrides: {
            "anthropic/claude-sonnet-4.5": {
              compat: {
                openRouterRouting: {
                  sort: "price",
                  data_collection: "deny",
                  only: ["amazon-bedrock"],
                  require_parameters: true,
                },
              },
            },
          },
        },
      },
    });
    expect(buildPiOpenRouterModelsConfig({})).toBeNull();
  });
});
