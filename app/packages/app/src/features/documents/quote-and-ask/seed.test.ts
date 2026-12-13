import { describe, expect, it } from "vitest";
import {
  MAX_QUOTE_CHARACTERS,
  buildQuoteAndAskPrompt,
  chooseQuoteAndAskModel,
  normalizeQuote,
  type RecentAgentChoice,
} from "./seed";

const agent = (over: Partial<RecentAgentChoice>): RecentAgentChoice => ({
  provider: "codex",
  model: "m1",
  updatedAt: new Date("2026-01-01T00:00:00Z"),
  workspaceId: "w1",
  ...over,
});

describe("normalizeQuote", () => {
  it("drops empty selections", () => {
    expect(normalizeQuote("  \n ")).toBeNull();
  });
  it("trims and bounds long selections", () => {
    expect(normalizeQuote("  hi  ")).toBe("hi");
    const long = normalizeQuote("x".repeat(MAX_QUOTE_CHARACTERS + 50))!;
    expect(long.length).toBe(MAX_QUOTE_CHARACTERS + 1);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("buildQuoteAndAskPrompt", () => {
  it("carries only the path and the quoted passage", () => {
    expect(buildQuoteAndAskPrompt({ path: "docs/a.md", quote: "one\ntwo" })).toBe(
      "I selected this passage in `docs/a.md`:\n\n> one\n> two\n\nSay briefly what this passage means in the document, then wait for my questions about it.",
    );
  });
});

describe("chooseQuoteAndAskModel", () => {
  const defaults = { provider: "claude", model: "sonnet" };
  it("uses the most recently active agent in the workspace", () => {
    const chosen = chooseQuoteAndAskModel({
      workspaceId: "w1",
      defaults,
      agents: [
        agent({ provider: "old", updatedAt: new Date("2025-01-01") }),
        agent({ provider: "new", model: null, updatedAt: new Date("2026-06-01") }),
        agent({ provider: "other", workspaceId: "w2", updatedAt: new Date("2027-01-01") }),
        agent({ provider: "gone", archivedAt: new Date(), updatedAt: new Date("2027-01-01") }),
        agent({ provider: "bg", background: true, updatedAt: new Date("2027-01-01") }),
      ],
    });
    expect(chosen).toEqual({ provider: "new" });
  });
  it("falls back to the saved default, then to nothing", () => {
    expect(chooseQuoteAndAskModel({ workspaceId: "w1", defaults, agents: [] })).toEqual({
      provider: "claude",
      model: "sonnet",
    });
    expect(chooseQuoteAndAskModel({ workspaceId: "w1", defaults: {}, agents: [] })).toBeNull();
  });
});
