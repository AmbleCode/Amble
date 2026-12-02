import { describe, expect, it } from "vitest";
import {
  CHAT_DRAIN_INTERRUPT_GRACE_MS,
  CHAT_DRAIN_MAX_TIMEOUT_MS,
  DEFAULT_CHAT_DRAIN_TIMEOUT_MS,
  chatDrainBudgetMs,
  chatDrainGraceMs,
  parseChatDrainTimeoutMs,
} from "./budget.js";

describe("chat drain timeout parsing", () => {
  it("keeps a deliberate zero and falls back for blank, junk and non-finite input", () => {
    expect(parseChatDrainTimeoutMs("0")).toBe(0);
    expect(parseChatDrainTimeoutMs(0)).toBe(0);
    expect(parseChatDrainTimeoutMs(undefined)).toBe(DEFAULT_CHAT_DRAIN_TIMEOUT_MS);
    expect(parseChatDrainTimeoutMs("  ")).toBe(DEFAULT_CHAT_DRAIN_TIMEOUT_MS);
    expect(parseChatDrainTimeoutMs("soon")).toBe(DEFAULT_CHAT_DRAIN_TIMEOUT_MS);
    expect(parseChatDrainTimeoutMs("Infinity")).toBe(DEFAULT_CHAT_DRAIN_TIMEOUT_MS);
  });
  it("reads seconds, clamps negatives to zero and caps a huge value", () => {
    expect(parseChatDrainTimeoutMs("30")).toBe(30_000);
    expect(parseChatDrainTimeoutMs("1.5")).toBe(1_500);
    expect(parseChatDrainTimeoutMs("-4")).toBe(0);
    expect(parseChatDrainTimeoutMs("999999")).toBe(CHAT_DRAIN_MAX_TIMEOUT_MS);
  });
  it("budgets the wait plus the notice grace", () => {
    expect(chatDrainBudgetMs({ AMBLE_CHAT_DRAIN_TIMEOUT_SECONDS: "10" })).toBe(
      10_000 + CHAT_DRAIN_INTERRUPT_GRACE_MS,
    );
    expect(chatDrainBudgetMs({})).toBe(
      DEFAULT_CHAT_DRAIN_TIMEOUT_MS + CHAT_DRAIN_INTERRUPT_GRACE_MS,
    );
  });
});

describe("chat drain notice grace", () => {
  it("is configurable, keeps zero, and falls back for junk", () => {
    expect(chatDrainGraceMs({})).toBe(CHAT_DRAIN_INTERRUPT_GRACE_MS);
    expect(chatDrainGraceMs({ AMBLE_CHAT_DRAIN_GRACE_SECONDS: "0" })).toBe(0);
    expect(chatDrainGraceMs({ AMBLE_CHAT_DRAIN_GRACE_SECONDS: "12" })).toBe(12_000);
    expect(chatDrainGraceMs({ AMBLE_CHAT_DRAIN_GRACE_SECONDS: "x" })).toBe(
      CHAT_DRAIN_INTERRUPT_GRACE_MS,
    );
    expect(chatDrainGraceMs({ AMBLE_CHAT_DRAIN_GRACE_SECONDS: "9999" })).toBe(60_000);
    expect(
      chatDrainBudgetMs({
        AMBLE_CHAT_DRAIN_TIMEOUT_SECONDS: "1",
        AMBLE_CHAT_DRAIN_GRACE_SECONDS: "2",
      }),
    ).toBe(3_000);
  });
});
