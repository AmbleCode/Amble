import { describe, expect, test } from "vitest";
import {
  emptyOpenRouterRoutingForm,
  openRouterRoutingFormFromUnknown,
  openRouterRoutingFromForm,
} from "./open-router-routing-model";

describe("OpenRouter routing form model", () => {
  test("empty fields clear routing instead of sending defaults", () => {
    expect(openRouterRoutingFromForm(emptyOpenRouterRoutingForm())).toEqual({
      config: {},
      error: null,
    });
  });

  test("maps routing preferences and per-model pins in both directions", () => {
    const saved = {
      sort: { by: "price", partition: "model" },
      only: ["amazon-bedrock", "anthropic"],
      ignore: ["openai"],
      order: ["anthropic", "amazon-bedrock"],
      require_parameters: true,
      data_collection: "deny",
      allow_fallbacks: false,
      models: {
        "anthropic/claude-sonnet-4.5": {
          ignore: ["openai"],
          data_collection: "deny",
        },
      },
    };
    const form = openRouterRoutingFormFromUnknown(saved);
    expect(form).toMatchObject({
      sort: "price",
      sortPartition: "model",
      only: "amazon-bedrock\nanthropic",
      ignore: "openai",
      requireParameters: "true",
      dataCollection: "deny",
      allowFallbacks: "false",
      modelOverrides: "anthropic/claude-sonnet-4.5: ignore=openai; data_collection=deny",
    });
    expect(openRouterRoutingFromForm(form)).toEqual({ config: saved, error: null });
  });

  test("rejects a malformed per-model override with its line number", () => {
    const result = openRouterRoutingFromForm({
      ...emptyOpenRouterRoutingForm(),
      modelOverrides: "anthropic/claude-sonnet-4.5: sort=cheapest",
    });
    expect(result.config).toBeNull();
    expect(result.error).toContain("Line 1");
  });
});
