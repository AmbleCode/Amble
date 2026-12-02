import { describe, expect, it } from "vitest";
import { markedSegments } from "./marked-segments";

describe("markedSegments", () => {
  it("splits text around marks and flags the current one", () => {
    const segments = markedSegments("one two three two", [
      { start: 4, end: 7 },
      { start: 14, end: 17, current: true },
    ]);
    expect(segments.map((s) => [s.text, s.marked, s.current])).toEqual([
      ["one ", false, false],
      ["two", true, false],
      [" three ", false, false],
      ["two", true, true],
    ]);
  });

  it("returns the whole text when there are no usable marks", () => {
    expect(markedSegments("abc", [])).toEqual([
      { start: 0, text: "abc", marked: false, current: false },
    ]);
    expect(markedSegments("abc", [{ start: 5, end: 9 }]).map((s) => s.text)).toEqual(["abc"]);
  });

  it("sorts, clamps and de-overlaps instead of trusting ranges", () => {
    const segments = markedSegments("abcdef", [
      { start: 3, end: 99 },
      { start: 0, end: 4 },
    ]);
    expect(segments.map((s) => [s.text, s.marked])).toEqual([
      ["abcd", true],
      ["ef", true],
    ]);
  });

  it("keys every segment by a unique offset", () => {
    const segments = markedSegments("a b a", [
      { start: 0, end: 1 },
      { start: 4, end: 5 },
    ]);
    expect(new Set(segments.map((s) => s.start)).size).toBe(segments.length);
  });
});
