import { describe, expect, it } from "vitest";
import { parseSuggestedReplies } from "./model";

describe("suggested replies", () => {
  it("reads the host's JSON list, dropping blank, repeated and overlong entries", () => {
    expect(
      parseSuggestedReplies(
        JSON.stringify({
          replies: [
            " Thanks, next? ",
            "thanks, next?",
            "",
            { text: "Show me the diff" },
            "x".repeat(201),
          ],
        }),
      ),
    ).toEqual(["Thanks, next?", "Show me the diff"]);
  });

  it("keeps at most three suggestions", () => {
    expect(
      parseSuggestedReplies(JSON.stringify({ replies: ["one", "two", "three", "four"] })),
    ).toEqual(["one", "two", "three"]);
  });

  it("returns nothing for missing or invalid answers", () => {
    expect(parseSuggestedReplies(undefined)).toEqual([]);
    expect(parseSuggestedReplies("not json")).toEqual([]);
    expect(parseSuggestedReplies(JSON.stringify({ replies: "no" }))).toEqual([]);
  });
});
