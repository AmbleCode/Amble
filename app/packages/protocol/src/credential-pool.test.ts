import { describe, expect, it } from "vitest";
import {
  ProviderAuthChangedMessageSchema,
  ProviderPoolRequestSchema,
  ProviderPoolResponseSchema,
} from "./credential-pool.js";
import { SessionInboundMessageSchema, WSOutboundMessageSchema } from "./messages.js";

describe("provider.pool wire contract", () => {
  it("accepts every operation and rejects malformed ones", () => {
    const base = { type: "provider.pool.request", requestId: "r1" } as const;
    for (const input of [
      { operation: "list" },
      { operation: "add-key", provider: "anthropic", label: "Work", apiKey: "sk" },
      { operation: "login-start", provider: "openai-codex" },
      { operation: "login-finish", flowId: "f", code: "abc#state" },
      { operation: "remove", provider: "anthropic", id: "abc123" },
      { operation: "move", provider: "anthropic", id: "abc123", position: 0 },
      { operation: "reset", provider: "anthropic" },
      { operation: "refresh", provider: "anthropic", id: "abc123" },
      { operation: "set-strategy", provider: "anthropic", strategy: "round_robin" },
      { operation: "set-adopt", enabled: true },
      { operation: "import-hermes", apply: false },
    ])
      expect(ProviderPoolRequestSchema.safeParse({ ...base, ...input }).success).toBe(true);
    for (const input of [
      { operation: "login-start", provider: "openrouter" },
      { operation: "set-strategy", provider: "anthropic", strategy: "fastest" },
      { operation: "move", provider: "anthropic", id: "abc123", position: -1 },
      { operation: "add-key", provider: "anthropic", label: " ", apiKey: "sk" },
      { operation: "nope" },
    ])
      expect(ProviderPoolRequestSchema.safeParse({ ...base, ...input }).success).toBe(false);
  });

  it("is part of the session message unions", () => {
    const request = { type: "provider.pool.request", requestId: "r1", operation: "list" };
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    const response = {
      type: "provider.pool.response",
      payload: {
        requestId: "r1",
        entries: [
          {
            id: "abc123",
            provider: "anthropic",
            label: "Work",
            authType: "api_key",
            source: "manual",
            priority: 0,
            status: "ok",
            requestCount: 0,
            borrowed: false,
          },
        ],
        strategies: { anthropic: "fill_first" },
        adoptExternalLogins: false,
      },
    };
    expect(ProviderPoolResponseSchema.safeParse(response).success).toBe(true);
    expect(WSOutboundMessageSchema.safeParse({ type: "session", message: response }).success).toBe(
      true,
    );
  });

  it("has no field that can carry a stored token", () => {
    const shape = JSON.stringify(
      ProviderPoolResponseSchema.shape.payload.shape.entries.element.shape,
    );
    expect(shape).not.toMatch(/accessToken|refreshToken|apiKey|idToken/);
  });
});

describe("sign-in health push (hermes-conduit)", () => {
  it("carries a state change and never a token", () => {
    const parsed = ProviderAuthChangedMessageSchema.safeParse({
      type: "provider.auth.changed",
      payload: {
        provider: "anthropic",
        entryId: "e1",
        label: "Work",
        status: "stale",
        reason: "terminal-authentication",
        checkedAt: 1,
      },
    });
    expect(parsed.success).toBe(true);
    expect(
      ProviderAuthChangedMessageSchema.safeParse({
        type: "provider.auth.changed",
        payload: {
          provider: "anthropic",
          entryId: "e1",
          label: "Work",
          status: "absent",
          checkedAt: 1,
        },
      }).success,
    ).toBe(false);
  });
});
