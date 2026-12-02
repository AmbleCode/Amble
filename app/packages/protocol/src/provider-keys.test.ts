import { describe, expect, it } from "vitest";
import { ProviderKeysRequestSchema, ProviderKeysResponseSchema } from "./provider-keys.js";

describe("provider keys wire contract", () => {
  it("accepts only explicit native adapters while preserving omitted-provider Codex semantics", () => {
    const request = {
      type: "provider.keys.request",
      requestId: "account",
      operation: "save-account",
      name: "Work",
    };
    expect(ProviderKeysRequestSchema.parse(request)).not.toHaveProperty("provider");
    for (const provider of ["codex", "claude", "copilot", "pi", "omp", "opencode"])
      expect(ProviderKeysRequestSchema.parse({ ...request, provider })).toHaveProperty(
        "provider",
        provider,
      );
    for (const provider of ["acp", "plugin", "unknown"])
      expect(ProviderKeysRequestSchema.safeParse({ ...request, provider }).success).toBe(false);
  });
  it("separates additional native metadata from API keys and bounds model-service selection", () => {
    const request = {
      type: "provider.keys.request",
      requestId: "new",
      operation: "save-account",
      provider: "omp",
      name: "Work",
      service: "anthropic",
    };
    expect(ProviderKeysRequestSchema.parse(request)).toEqual(request);
    for (const service of ["", "../private", "x".repeat(101)])
      expect(ProviderKeysRequestSchema.safeParse({ ...request, service }).success).toBe(false);
    expect(
      ProviderKeysRequestSchema.safeParse({ ...request, operation: "save", apiKey: "secret" })
        .success,
    ).toBe(false);
    const entry = {
      id: "cli-account-omp",
      provider: "omp",
      name: "Work",
      service: "anthropic",
      kind: "cli-account",
      enabled: false,
    };
    const response = {
      type: "provider.keys.response",
      payload: { requestId: "new", entries: [entry] },
    };
    expect(ProviderKeysResponseSchema.parse(response).payload.entries).toEqual([entry]);
    expect(
      ProviderKeysResponseSchema.safeParse({
        ...response,
        payload: { ...response.payload, entries: [{ ...entry, kind: undefined }] },
      }).success,
    ).toBe(false);
    expect(
      ProviderKeysRequestSchema.parse({
        type: "provider.keys.request",
        requestId: "new",
        operation: "list-accounts",
        catalogVersion: 3,
      }),
    ).toHaveProperty("catalogVersion", 3);
  });
  it("bounds native account names and removes arbitrary credential/home input", () => {
    const request = {
      type: "provider.keys.request",
      requestId: "account",
      operation: "save-account",
      name: " Work ",
      CODEX_HOME: "private-home",
      apiKey: "secret",
    };
    expect(ProviderKeysRequestSchema.parse(request)).toEqual({
      type: request.type,
      requestId: "account",
      operation: "save-account",
      name: "Work",
    });
    for (const name of ["", "  ", "x".repeat(101)])
      expect(ProviderKeysRequestSchema.safeParse({ ...request, name }).success).toBe(false);
    const response = ProviderKeysResponseSchema.parse({
      type: "provider.keys.response",
      payload: {
        requestId: "account",
        entries: [
          {
            id: "cli-account-work",
            provider: "codex",
            name: "Work",
            enabled: false,
            kind: "cli-account",
            home: "private-home",
            token: "secret",
          },
        ],
      },
    });
    expect(response.payload.entries[0].kind).toBe("cli-account");
    expect(JSON.stringify(response)).not.toMatch(/private-home|secret/);
  });
  it("bounds credential writes and exposes metadata only in responses", () => {
    expect(
      ProviderKeysRequestSchema.safeParse({
        type: "provider.keys.request",
        requestId: "1",
        operation: "save",
        provider: "codex",
        name: "Work",
        apiKey: "key",
      }).success,
    ).toBe(true);
    expect(
      ProviderKeysRequestSchema.safeParse({
        type: "provider.keys.request",
        requestId: "1",
        operation: "save",
        provider: "unknown",
        name: "Work",
        apiKey: "key",
      }).success,
    ).toBe(false);
    const response = ProviderKeysResponseSchema.parse({
      type: "provider.keys.response",
      payload: {
        requestId: "1",
        entries: [
          {
            id: "direct-key-work",
            provider: "codex",
            name: "Work",
            enabled: true,
            apiKey: "secret",
          },
        ],
      },
    });
    expect(JSON.stringify(response)).not.toContain("secret");
    expect(
      ProviderKeysRequestSchema.safeParse({
        type: "provider.keys.request",
        requestId: "2",
        operation: "save",
        catalogVersion: 2,
        provider: "opencode-zen",
        name: "Personal",
        apiKey: "key",
      }).success,
    ).toBe(true);
    expect(
      ProviderKeysRequestSchema.safeParse({
        type: "provider.keys.request",
        requestId: "3",
        operation: "edit",
        catalogVersion: 2,
        id: "direct-key-work",
        name: "Renamed",
      }).success,
    ).toBe(true);
    const expanded = ProviderKeysResponseSchema.parse({
      type: "provider.keys.response",
      payload: {
        requestId: "4",
        entries: [{ id: "direct-key-groq", provider: "groq", name: "Work", enabled: true }],
        sources: ["groq", "opencode-zen"],
      },
    });
    expect(expanded.payload.sources).toEqual(["groq", "opencode-zen"]);
  });
});
