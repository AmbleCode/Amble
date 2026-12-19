import { describe, expect, it } from "vitest";
import {
  DEFAULT_DRAFT_PAUSE_DELAY_MS,
  isDraftAskable,
  normalizeDraftPauseDelayMs,
  parseDraftGuesses,
} from "./model";

describe("isDraftAskable", () => {
  it("accepts non-command drafts within bounds", () => {
    expect(isDraftAskable("Can")).toBe(true);
    expect(isDraftAskable("  Can you check ")).toBe(true);
    expect(isDraftAskable("a".repeat(2000))).toBe(true);
  });

  it("rejects short, overlong, or command drafts", () => {
    expect(isDraftAskable("")).toBe(false);
    expect(isDraftAskable("ab")).toBe(false);
    expect(isDraftAskable("   ab  ")).toBe(false);
    expect(isDraftAskable("a".repeat(2001))).toBe(false);
    expect(isDraftAskable("/compact")).toBe(false);
    expect(isDraftAskable("  !git status")).toBe(false);
  });
});

describe("parseDraftGuesses", () => {
  it("parses continuations with leading space and deduplicates whole replies", () => {
    const parsed = parseDraftGuesses(
      JSON.stringify({
        next: [
          { text: " the failing test" },
          { text: " the  failing test" },
          { text: ", please" },
          { text: "x".repeat(61) },
          { text: " right now" },
          { text: " extra" },
        ],
        replies: [
          { text: "Check the failing test" },
          { text: "check the failing test" },
          { text: "Run the failing test suite" },
        ],
      }),
    );
    expect(parsed).toEqual({
      next: [" the failing test", ", please", " right now"],
      replies: ["Check the failing test", "Run the failing test suite"],
    });
  });

  it("returns empty guesses for invalid or empty input", () => {
    expect(parseDraftGuesses(undefined)).toEqual({ next: [], replies: [] });
    expect(parseDraftGuesses("not-json")).toEqual({ next: [], replies: [] });
  });
});

describe("normalizeDraftPauseDelayMs", () => {
  it("keeps supported pause delays and falls back to 1200ms", () => {
    expect(normalizeDraftPauseDelayMs(800)).toBe(800);
    expect(normalizeDraftPauseDelayMs(5000)).toBe(5000);
    expect(normalizeDraftPauseDelayMs(999)).toBe(DEFAULT_DRAFT_PAUSE_DELAY_MS);
  });
});
