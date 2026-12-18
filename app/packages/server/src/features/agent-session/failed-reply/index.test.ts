import { describe, expect, it } from "vitest";
import { lastAssistantMessageText } from "../../../server/agent/assistant-message.js";
import {
  classifyTurnFailure,
  encodeTurnFailureMessageId,
  readsAsOneReplyWithFailure,
  type TurnFailureKind,
} from "./index.js";

const NOW = Date.UTC(2026, 11, 15, 12);

describe("classifyTurnFailure", () => {
  const recorded: Array<[string, string, TurnFailureKind]> = [
    ["claude", "Claude AI usage limit reached|1797350400", "limit"],
    ["claude", "You've hit your session limit · resets 3am", "limit"],
    [
      "claude",
      'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}',
      "outage",
    ],
    [
      "claude",
      'API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
      "auth",
    ],
    ["claude", "Not logged in · Please run /login", "auth"],
    ["claude", "API Error: 400 prompt is too long: 213000 tokens > 200000 maximum", "too_long"],
    ["claude", "Credit balance is too low", "budget"],
    ["codex", "You've hit your usage limit. Try again in 3 hours 12 minutes.", "limit"],
    ["codex", "stream disconnected before completion: error sending request", "outage"],
    ["codex", "unexpected status 401 Unauthorized", "auth"],
    ["codex", "context_length_exceeded", "too_long"],
    ["opencode", "Model not found: opencode/nope", "no_model"],
    ["opencode", "429 Too Many Requests", "limit"],
    ["opencode", "Insufficient balance. Add credits to continue.", "budget"],
    ["gemini", "RESOURCE_EXHAUSTED: please slow down", "limit"],
    ["opencode", "upstream_rate_limit: the model is at capacity", "busy"],
    ["copilot", "ACP agent process exited: connection closed", "outage"],
    ["cursor", "400 Bad Request: invalid_request_error", "rejected"],
    ["cursor", "Something nobody has seen before", "generic"],
    ["claude", "Claude run failed", "generic"],
    ["codex", "", "generic"],
  ];

  it.each(recorded)("%s: %s -> %s", (provider, text, kind) => {
    expect(classifyTurnFailure({ provider, text }, NOW)).toMatchObject({ kind, provider });
  });

  it("prefers the provider's structured limit over its wording", () => {
    const resetsAt = NOW + 7_200_000;
    expect(
      classifyTurnFailure(
        {
          provider: "claude",
          text: "Claude run failed",
          limit: { kind: "usage", source: "claude", resetsAt },
        },
        NOW,
      ),
    ).toEqual({ kind: "limit", provider: "claude", resetsAt });
    expect(
      classifyTurnFailure(
        { provider: "opencode", text: "nope", limit: { kind: "billing", source: "opencode" } },
        NOW,
      ),
    ).toEqual({ kind: "budget", provider: "opencode" });
    expect(
      classifyTurnFailure(
        { provider: "opencode", text: "nope", limit: { kind: "rate", source: "http" } },
        NOW,
      ),
    ).toEqual({ kind: "limit", provider: "opencode" });
  });

  it("reads the reset time from text when there is no structured one", () => {
    expect(
      classifyTurnFailure(
        { provider: "claude", text: `Claude AI usage limit reached|${NOW / 1000 + 600}` },
        NOW,
      ).resetsAt,
    ).toBe(NOW + 600_000);
    expect(
      classifyTurnFailure(
        {
          provider: "codex",
          text: "You've hit your usage limit. Try again in 3 hours 12 minutes.",
        },
        NOW,
      ).resetsAt,
    ).toBe(NOW + 11_520_000);
  });

  it("gives no reset time when it is missing, past or unreadable", () => {
    for (const text of [
      "usage limit reached",
      `Claude AI usage limit reached|${NOW / 1000 - 5}`,
      "You've hit your session limit · resets 3am",
    ])
      expect(classifyTurnFailure({ provider: "claude", text }, NOW).resetsAt).toBeUndefined();
  });
});

describe("the failure row", () => {
  const id = encodeTurnFailureMessageId(
    { kind: "limit", provider: "my:provider", resetsAt: NOW },
    "abc",
  );

  it("encodes kind, provider and reset time", () => {
    expect(id).toBe(`amble-turn-failure:limit:my%3Aprovider:${NOW}:abc`);
  });

  it("is still read as one reply with the partial text before it", () => {
    const partial = {
      item: { type: "assistant_message" as const, text: "Half an answer. ", messageId: "m1" },
      turnId: "t1",
    };
    const failure = {
      item: { type: "assistant_message" as const, text: "[System Error] boom", messageId: id },
      turnId: "t1",
    };
    expect(lastAssistantMessageText([partial, failure])).toBe(
      "Half an answer. [System Error] boom",
    );
    expect(readsAsOneReplyWithFailure(partial, { ...failure, turnId: "t2" })).toBe(false);
  });
});
