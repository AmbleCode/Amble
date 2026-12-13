import { describe, expect, it } from "vitest";
import { buildFindPattern, findSpans } from "./pattern";

describe("buildFindPattern", () => {
  it("returns null for an empty or blank query", () => {
    expect(buildFindPattern("")).toBeNull();
    expect(buildFindPattern("   ")).toBeNull();
  });

  it("escapes pattern characters so the query is literal", () => {
    const pattern = buildFindPattern("a.b(c)")!;
    expect("a.b(c) axb(c)".match(pattern)).toEqual(["a.b(c)"]);
  });

  it("matches case-insensitively and across any whitespace", () => {
    const pattern = buildFindPattern("Hello   world")!;
    expect("hello\n world".match(pattern)).toEqual(["hello\n world"]);
  });
});

describe("findSpans", () => {
  it("finds every match inside one text", () => {
    const spans = findSpans(["one two one"], buildFindPattern("one")!);
    expect(spans.map((s) => [s.startOffset, s.endOffset])).toEqual([
      [0, 3],
      [8, 11],
    ]);
  });

  it("maps a match that spans inline markup back to both texts", () => {
    const spans = findSpans(["say hel", "lo there"], buildFindPattern("hello")!);
    expect(spans).toEqual([{ startSlice: 0, startOffset: 4, endSlice: 1, endOffset: 2 }]);
  });

  it("returns nothing when the text has no match", () => {
    expect(findSpans(["abc"], buildFindPattern("z")!)).toEqual([]);
  });
});
