import { describe, expect, it } from "vitest";
import { findPromptHistoryCompletion, parsePromptSuggestion } from "./model";

describe("parsePromptSuggestion", () => {
  it("reads one short suggestion from the side answer", () => {
    expect(parsePromptSuggestion(JSON.stringify({ text: "  Run the tests  " }))).toBe(
      "Run the tests",
    );
    expect(parsePromptSuggestion(JSON.stringify({ text: "" }))).toBe("");
    expect(parsePromptSuggestion(JSON.stringify({ text: "x".repeat(121) }))).toBe("");
    expect(
      parsePromptSuggestion(
        JSON.stringify({
          text: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen",
        }),
      ),
    ).toBe("");
    expect(parsePromptSuggestion(JSON.stringify({ text: "line one\nline two" }))).toBe("");
  });

  it("returns nothing for missing or invalid answers", () => {
    expect(parsePromptSuggestion(undefined)).toBe("");
    expect(parsePromptSuggestion("not json")).toBe("");
    expect(parsePromptSuggestion(JSON.stringify({ text: 1 }))).toBe("");
  });
});

describe("findPromptHistoryCompletion", () => {
  const sent = ["Run the failing tests in the app", "Show git status", "Run the linter"];

  it("completes the newest matching sent prompt", () => {
    expect(findPromptHistoryCompletion("Run the", sent)).toBe(" failing tests in the app");
    expect(findPromptHistoryCompletion("run THE", sent)).toBe(" failing tests in the app");
    expect(findPromptHistoryCompletion("Show", sent)).toBe(" git status");
  });

  it("does not complete commands, blanks, trailing spaces or exact prompts", () => {
    expect(findPromptHistoryCompletion("", sent)).toBeNull();
    expect(findPromptHistoryCompletion("/run", ["/run the app"])).toBeNull();
    expect(findPromptHistoryCompletion("!git", ["!git status"])).toBeNull();
    expect(findPromptHistoryCompletion("Run the ", ["Run the tests"])).toBeNull();
    expect(findPromptHistoryCompletion("Run the failing tests in the app", sent)).toBeNull();
    expect(findPromptHistoryCompletion("nothing", sent)).toBeNull();
  });
});
