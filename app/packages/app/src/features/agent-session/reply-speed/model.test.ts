import { describe, expect, it } from "vitest";
import { replyTokensPerSecond } from "./model";

describe("replyTokensPerSecond", () => {
  it("reads the measured turn speed Pi and OMP report", () => {
    expect(
      replyTokensPerSecond([
        { label: "Model", value: "gpt" },
        { label: "Speed", value: "~42 tok/s" },
      ]),
    ).toBe(42);
  });

  it("reads OpenCode 2's whole turn rate and ignores its last-step Response rate", () => {
    expect(
      replyTokensPerSecond([
        { label: "Response", value: "~190 tok/s" },
        { label: "Whole turn", value: "~37 tok/s" },
      ]),
    ).toBe(37);
    expect(replyTokensPerSecond([{ label: "Response", value: "~190 tok/s" }])).toBeNull();
  });

  it("shows nothing when the provider measured no speed", () => {
    expect(replyTokensPerSecond(undefined)).toBeNull();
    expect(replyTokensPerSecond([])).toBeNull();
    // Claude's turn metrics carry tokens and a duration, but no speed: none is derived from them.
    expect(
      replyTokensPerSecond([
        { label: "Tokens", value: "12.0K ↑ · 900 ↓" },
        { label: "Model time", value: "9.0s" },
      ]),
    ).toBeNull();
  });

  it.each(["42 tok/s", "~0 tok/s", "~-3 tok/s", "~4.5 tok/s", "~99999 tok/s", "fast", ""])(
    "refuses a value that is not the host's rate: %j",
    (value) => {
      expect(replyTokensPerSecond([{ label: "Speed", value }])).toBeNull();
    },
  );

  it("takes another turn-speed label when the first is unusable", () => {
    expect(
      replyTokensPerSecond([
        { label: "Speed", value: "n/a" },
        { label: "Whole turn", value: "~12 tok/s" },
      ]),
    ).toBe(12);
  });
});
