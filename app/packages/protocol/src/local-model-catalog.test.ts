import { describe, expect, test } from "vitest";
import {
  LocalModelCapabilitiesSchema,
  LocalModelCatalogRequestSchema,
  LocalModelConnectionSchema,
  LocalModelEntrySchema,
  LocalModelCatalogResponseSchema,
} from "./local-model-catalog.js";

const entry = {
  key: "ollama:llama3.2",
  modelId: "llama3.2",
  displayName: "Llama 3.2",
  provider: "ollama" as const,
  baseUrl: "http://127.0.0.1:11434",
  location: "computer" as const,
  capabilities: {},
  status: "available" as const,
};

describe("local model catalog protocol", () => {
  test("accepts optional discovery request fields", () => {
    expect(
      LocalModelCatalogRequestSchema.parse({
        type: "localmodel.catalog.request",
        requestId: "req-1",
        operation: "discover",
      }),
    ).toMatchObject({ operation: "discover" });
    expect(
      LocalModelCatalogRequestSchema.parse({
        type: "localmodel.catalog.request",
        requestId: "req-2",
        operation: "connect",
        connection: { address: "http://localhost:1234/v1" },
        modelId: "model-a",
        providerId: "local-profile",
      }),
    ).toMatchObject({ modelId: "model-a", providerId: "local-profile" });
  });

  test("enforces connection, context, timeout, and model bounds", () => {
    expect(() => LocalModelConnectionSchema.parse({ address: "" })).toThrow();
    expect(() => LocalModelConnectionSchema.parse({ address: "a".repeat(2049) })).toThrow();
    expect(() =>
      LocalModelConnectionSchema.parse({ address: "http://localhost", timeoutMs: 999 }),
    ).toThrow();
    expect(() =>
      LocalModelConnectionSchema.parse({ address: "http://localhost", timeoutMs: 120001 }),
    ).toThrow();
    expect(() =>
      LocalModelConnectionSchema.parse({ address: "http://localhost", contextLength: 1023 }),
    ).toThrow();
    expect(() =>
      LocalModelConnectionSchema.parse({ address: "http://localhost", contextLength: 2097153 }),
    ).toThrow();
    expect(() =>
      LocalModelCatalogRequestSchema.parse({
        type: "localmodel.catalog.request",
        requestId: "r",
        operation: "test",
        modelId: "",
      }),
    ).toThrow();
    expect(() =>
      LocalModelCatalogRequestSchema.parse({
        type: "localmodel.catalog.request",
        requestId: "r",
        operation: "test",
        modelId: "m".repeat(1001),
      }),
    ).toThrow();
  });

  test("keeps optional capability booleans and strips secrets from model entries", () => {
    expect(LocalModelCapabilitiesSchema.parse({ text: false, tools: true })).toEqual({
      text: false,
      tools: true,
    });
    expect(LocalModelCapabilitiesSchema.parse({})).toEqual({});
    const parsed = LocalModelEntrySchema.parse({ ...entry, apiKey: "secret" });
    expect(parsed).not.toHaveProperty("apiKey");
  });

  test("accepts a bounded response with optional diagnostics", () => {
    const parsed = LocalModelCatalogResponseSchema.parse({
      type: "localmodel.catalog.response",
      payload: {
        requestId: "req-3",
        models: [entry],
        servers: [],
        diagnostic: { code: "LOCAL_MODEL_OFFLINE", message: "offline" },
      },
    });
    expect(parsed.payload.models).toHaveLength(1);
  });
});
