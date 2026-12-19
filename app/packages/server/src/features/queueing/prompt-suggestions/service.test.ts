import { describe, expect, it } from "vitest";
import { isPromptSuggestionsRequest } from "./commands.js";
import { parsePromptSuggestionText } from "./service.js";

describe("prompt suggestions", () => {
  it("recognizes only the bare internal command", () => {
    expect(isPromptSuggestionsRequest("/suggest-prompt")).toBe(true);
    expect(isPromptSuggestionsRequest("  /suggest-prompt \n")).toBe(true);
    expect(isPromptSuggestionsRequest("/suggest-prompt now")).toBe(false);
    expect(isPromptSuggestionsRequest("hello")).toBe(false);
    expect(isPromptSuggestionsRequest(undefined)).toBe(false);
  });

  it("reads a short suggestion from the model JSON", () => {
    expect(parsePromptSuggestionText('{"text":"  Run the tests and show failures  "}')).toBe(
      "Run the tests and show failures",
    );
    expect(parsePromptSuggestionText('```json\n{"text":"Open the settings page"}\n```')).toBe(
      "Open the settings page",
    );
  });

  it("rejects overlong, markup, assistant-voice and repeated replies", () => {
    expect(parsePromptSuggestionText(JSON.stringify({ text: "x".repeat(121) }))).toBe("");
    expect(
      parsePromptSuggestionText(
        JSON.stringify({
          text: "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen",
        }),
      ),
    ).toBe("");
    expect(parsePromptSuggestionText('{"text":"**Check** the tests"}')).toBe("");
    expect(parsePromptSuggestionText('{"text":"- Check the tests"}')).toBe("");
    expect(parsePromptSuggestionText('{"text":"I can help with that"}')).toBe("");
    expect(parsePromptSuggestionText('{"text":"Here is the summary"}')).toBe("");
    expect(
      parsePromptSuggestionText('{"text":"Run the failing test"}', "Run the failing test"),
    ).toBe("");
    expect(parsePromptSuggestionText('{"text":"Line one\\nLine two"}')).toBe("");
    expect(parsePromptSuggestionText('{"text":""}')).toBe("");
    expect(parsePromptSuggestionText(undefined)).toBe("");
  });
});
