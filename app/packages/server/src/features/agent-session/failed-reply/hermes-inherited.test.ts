// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// ConduitTests/TurnFailureTests.swift at ac64adba.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: the classification cases, ported to vitest against Amble's classifier.
// Hermes reads an error_surface object; Amble reads the provider's error text and limit signal.
import { describe, expect, it } from "vitest";
import { classifyTurnFailure, type TurnFailureKind } from "./index.js";

const NOW = 1_796_990_000_000;
const kindOf = (text: string) => classifyTurnFailure({ provider: "custom", text }, NOW).kind;

describe("Hermes Conduit TurnFailureTests: kinds", () => {
  it("testErrorSurfaceAloneGivesTheKind: a rate_limit failure that is the account's limit", () => {
    const text = "HTTP 429: Rate limit exceeded for api_key: abc";
    expect(
      classifyTurnFailure(
        { provider: "custom", text, limit: { kind: "usage", source: "http" } },
        NOW,
      ).kind,
    ).toBe("limit");
    expect(kindOf(text)).toBe("limit");
  });

  it("testANoticeKeepsHermesWordsWithoutTheRefLineAndTheReset: the reset is kept", () => {
    expect(
      classifyTurnFailure(
        {
          provider: "custom",
          text: "HTTP 429",
          limit: { kind: "usage", source: "http", resetsAt: 1_797_000_161_000 },
        },
        NOW,
      ),
    ).toEqual({ kind: "limit", provider: "custom", resetsAt: 1_797_000_161_000 });
  });

  it.each<[string, TurnFailureKind]>([
    ["format_error", "rejected"],
    ["context_overflow", "too_long"],
    ["server_error", "outage"],
    ["auth", "auth"],
    ["billing", "budget"],
    ["agent_init_failed", "generic"],
  ])("testKindsFromCodesAndLayers: %s -> %s", (code, kind) => {
    expect(kindOf(`Provider run failed\n\ncode: ${code}`)).toBe(kind);
  });

  it("testStructuredJSONErrorReachesDetails: the kind of a structured 400", () => {
    expect(kindOf('{"status":400,"message":"bad tool schema"}\n\ncode: format_error')).toBe(
      "rejected",
    );
  });
});
