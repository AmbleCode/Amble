import { describe, expect, it } from "vitest";
import {
  applySuggestion,
  mentionErrorMessage,
  mentionQuery,
  resolveMention,
  stageMentionDraft,
  suggestBots,
} from "./parse";

const bots = [
  { id: "a", name: "Ada" },
  { id: "b", name: "Research Bot" },
  { id: "c", name: "Research" },
  { id: "d", name: "Ravi" },
  { id: "e", name: "  " },
];

describe("resolveMention", () => {
  it("routes an exact, case-insensitive name and trims the rest", () => {
    expect(resolveMention("@ada   fix the build", bots)).toEqual({
      kind: "routed",
      bot: bots[0],
      rest: "fix the build",
    });
  });

  it("prefers the longest exact name containing spaces", () => {
    const result = resolveMention("@research bot summarize", bots);
    expect(result).toEqual({ kind: "routed", bot: bots[1], rest: "summarize" });
    expect(resolveMention("@Research summarize", bots)).toEqual({
      kind: "routed",
      bot: bots[2],
      rest: "summarize",
    });
  });

  it("accepts a unique prefix and reports an ambiguous one", () => {
    expect(resolveMention("@Ad hello", bots)).toMatchObject({ kind: "routed", bot: bots[0] });
    expect(resolveMention("@R hello", bots)).toMatchObject({ kind: "ambiguous", query: "R" });
  });

  it("reports duplicate exact names as ambiguous", () => {
    const twins = [
      { id: "1", name: "Sam" },
      { id: "2", name: "sam" },
    ];
    expect(resolveMention("@Sam hi", twins)).toMatchObject({ kind: "ambiguous" });
  });

  it("reports an unknown name and an empty message", () => {
    expect(resolveMention("@Zed hello", bots)).toEqual({ kind: "unknown", query: "Zed" });
    expect(resolveMention("@Ada  ", bots)).toEqual({ kind: "empty", bot: bots[0] });
  });

  it("treats a mention in the middle of a sentence as ordinary text", () => {
    expect(resolveMention("please ask @Ada to help", bots)).toEqual({ kind: "none" });
    expect(resolveMention("email me", bots)).toEqual({ kind: "none" });
  });

  it("leaves file-like mentions alone", () => {
    expect(resolveMention("@src/app.ts explain", bots)).toEqual({ kind: "none" });
    expect(resolveMention("@", bots)).toEqual({ kind: "none" });
  });

  it("does not let a name match only part of a word", () => {
    expect(resolveMention("@Adage hello", bots)).toEqual({ kind: "unknown", query: "Adage" });
  });
});

describe("autocomplete helpers", () => {
  it("finds the query only for a leading @", () => {
    expect(mentionQuery("@Ra")).toBe("Ra");
    expect(mentionQuery("  @")).toBe("");
    expect(mentionQuery("hi @Ra")).toBeNull();
    expect(mentionQuery("@Ra\nmore")).toBeNull();
  });

  it("suggests by prefix, skipping unnamed bots", () => {
    expect(suggestBots("r", bots).map((bot) => bot.id)).toEqual(["b", "c", "d"]);
    expect(suggestBots("", bots)).toHaveLength(4);
    expect(suggestBots("zz", bots)).toEqual([]);
  });

  it("applies a suggestion with a trailing space", () => {
    expect(applySuggestion("@Ra", bots[3])).toBe("@Ravi ");
  });

  it("keeps an existing draft when staging a routed message", () => {
    expect(stageMentionDraft(undefined, "hi")).toBe("hi");
    expect(stageMentionDraft("keep this\n", "hi")).toBe("keep this\nhi");
  });

  it("gives every failed resolution a coded message and none to the others", () => {
    expect(mentionErrorMessage({ kind: "unknown", query: "Zed" })).toContain(
      "DOTS_MENTION_UNKNOWN",
    );
    expect(mentionErrorMessage({ kind: "none" })).toBeNull();
    expect(mentionErrorMessage({ kind: "routed", bot: bots[0], rest: "x" })).toBeNull();
  });
});
