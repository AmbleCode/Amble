import { describe, expect, it } from "vitest";
import { applyTag, extractTags, findActiveTag, matchTargets, type TagTarget } from "./tags";

const target = (name: string, key = name): TagTarget => ({
  key,
  name,
  kind: "bot",
  serverId: "host",
  agentId: `agent-${key}`,
});
const targets = [
  target("RImuru"),
  target("Research"),
  target("Research Bot"),
  target("Shuna the Cook"),
];
const names = (text: string) => extractTags(text, targets).tags.map((tag) => tag.name);

describe("extractTags", () => {
  it("takes the tag out of the message, wherever it is", () => {
    expect(extractTags("@rimuru fix the build", targets)).toMatchObject({
      body: "fix the build",
      tags: [{ name: "RImuru" }],
    });
    expect(extractTags("@RImuru, fix the build", targets).body).toBe("fix the build");
    expect(extractTags("fix the build @RImuru", targets).body).toBe("fix the build");
    expect(extractTags("please ask @RImuru to look", targets).body).toBe("please ask to look");
    expect(extractTags("this is for @RImuru.", targets).body).toBe("this is for.");
  });

  it("matches names with spaces, longest first", () => {
    expect(names("@research bot summarize")).toEqual(["Research Bot"]);
    expect(names("@Research summarize")).toEqual(["Research"]);
    expect(extractTags("@Shuna the Cook dinner?", targets).body).toBe("dinner?");
  });

  it("sends to each of several tags, once each", () => {
    const result = extractTags("@RImuru @Research Bot ship it @rimuru", targets);
    expect(result.tags.map((tag) => tag.name)).toEqual(["RImuru", "Research Bot"]);
    expect(result.body).toBe("ship it");
  });

  it("leaves everything else as ordinary text", () => {
    for (const text of [
      "@Nobody hello",
      "@RImu hello",
      "@RImurux hello",
      "mail me@RImuru",
      "open @RImuru.ts",
      "open @Research/notes",
      "run `@RImuru` literally",
      "```\n@RImuru\n```",
      "> @RImuru said so\nwhat does that mean?",
    ])
      expect(extractTags(text, targets), text).toEqual({ tags: [], body: text, ambiguous: null });
  });

  it("refuses a name two of them share", () => {
    const twins = [target("Sam", "1"), target("sam", "2")];
    expect(extractTags("@Sam hi", twins)).toMatchObject({ tags: [], ambiguous: "Sam" });
  });
});

describe("suggestions", () => {
  it("finds the name being typed, spaces included", () => {
    expect(findActiveTag("hi @Research B")).toEqual({ start: 3, end: 14, query: "Research B" });
    expect(findActiveTag("@")).toMatchObject({ query: "" });
    expect(findActiveTag("me@x")).toBeNull();
    expect(findActiveTag("@ hello")).toBeNull();
    expect(findActiveTag("@Ada\nmore")).toBeNull();
  });

  it("offers matching names and fills the chosen one", () => {
    expect(matchTargets("res", targets).map((row) => row.name)).toEqual([
      "Research",
      "Research Bot",
    ]);
    expect(matchTargets("research bot ", targets)).toEqual([]);
    const tag = findActiveTag("ask @res now", 8)!;
    expect(applyTag("ask @res now", tag, "Research Bot")).toBe("ask @Research Bot now");
  });
});
