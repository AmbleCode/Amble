import { describe, expect, it } from "vitest";
import { isSuggestedRepliesRequest } from "./commands.js";
import { parseSuggestedRepliesText } from "./service.js";

describe("suggested replies", () => {
  it("recognizes only the bare internal command", () => {
    expect(isSuggestedRepliesRequest("/suggest-replies")).toBe(true);
    expect(isSuggestedRepliesRequest("  /suggest-replies \n")).toBe(true);
    expect(isSuggestedRepliesRequest("/suggest-replies now")).toBe(false);
    expect(isSuggestedRepliesRequest("hello")).toBe(false);
    expect(isSuggestedRepliesRequest(undefined)).toBe(false);
  });

  it("reads the model's JSON and keeps a short, unique list", () => {
    expect(
      parseSuggestedRepliesText(
        JSON.stringify({
          replies: [
            { text: "  Thanks, next step?  " },
            { text: "thanks, next step?" },
            { text: "" },
            { text: "Show me the diff" },
          ],
        }),
      ),
    ).toEqual(["Thanks, next step?", "Show me the diff"]);
  });

  it("accepts a fenced answer and a bare string array", () => {
    expect(parseSuggestedRepliesText('```json\n{"replies":["Yes please","Not now"]}\n```')).toEqual(
      ["Yes please", "Not now"],
    );
    expect(parseSuggestedRepliesText('{"replies":["one","two","three","four"]}')).toHaveLength(3);
  });

  it("returns nothing for invalid or overlong output", () => {
    expect(parseSuggestedRepliesText("not json")).toEqual([]);
    expect(parseSuggestedRepliesText('{"replies":[]}')).toEqual([]);
    expect(parseSuggestedRepliesText(JSON.stringify({ replies: ["x".repeat(201)] }))).toEqual([]);
    expect(parseSuggestedRepliesText(undefined)).toEqual([]);
  });
});
