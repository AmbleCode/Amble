import { describe, expect, test } from "vitest";
import {
  BotRunReflectionCallRequestSchema,
  BotRunReflectionCallResponseSchema,
  BotRunReflectionRequestSchema,
} from "./bot-run-reflection.js";
import {
  ServerInfoStatusPayloadSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
} from "./messages.js";

const thresholds = {
  minToolCalls: 8,
  minDistinctTools: 2,
  minDurationMs: 300_000,
  maxPerBotPerDay: 2,
  maxPerDayTotal: 10,
  minGapBetweenBotMs: 21_600_000,
};

describe("bot.run-reflection wire", () => {
  test("get and partial set parse; unknown fields and out-of-range values do not", () => {
    expect(BotRunReflectionRequestSchema.safeParse({ action: "get" }).success).toBe(true);
    expect(
      BotRunReflectionRequestSchema.safeParse({
        action: "set",
        enabled: true,
        thresholds: { minToolCalls: 5 },
        resetThresholds: true,
      }).success,
    ).toBe(true);
    for (const bad of [
      { action: "set", thresholds: { minGapBetweenBotMs: 899_999 } },
      { action: "set", thresholds: { minToolCalls: 0 } },
      { action: "set", thresholds: { maxPromptChars: 500 } },
      { action: "set", resetThresholds: false },
      { action: "get", enabled: true },
      { action: "approve" },
    ])
      expect(BotRunReflectionRequestSchema.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
  });

  test("request and response frames are part of the session unions", () => {
    const request = {
      type: "song.run-reflection.request",
      requestId: "r1",
      request: { action: "get" },
    };
    expect(BotRunReflectionCallRequestSchema.safeParse(request).success).toBe(true);
    expect(SessionInboundMessageSchema.safeParse(request).success).toBe(true);
    const response = {
      type: "song.run-reflection.response",
      payload: {
        requestId: "r1",
        result: { enabled: false, thresholds, defaults: thresholds },
        error: null,
      },
    };
    expect(BotRunReflectionCallResponseSchema.safeParse(response).success).toBe(true);
    expect(SessionOutboundMessageSchema.safeParse(response).success).toBe(true);
  });

  test("server_info carries the optional flag and still parses without it", () => {
    const base = { status: "server_info", serverId: "srv_test" } as const;
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...base, features: { songRunReflection: true } })
        .features,
    ).toEqual({ songRunReflection: true });
    expect(
      ServerInfoStatusPayloadSchema.parse({ ...base, features: { songRunAudit: true } }).features,
    ).toEqual({ songRunAudit: true });
  });
});
