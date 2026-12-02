import { describe, expect, it } from "vitest";
import { removedTotal, summarizeLosses } from "./summary";

describe("summarizeLosses", () => {
  it("groups counters into stable categories and omits empty ones", () => {
    expect(
      summarizeLosses({
        stylesheet: 2,
        "css-url": 1,
        image: 3,
        "svg-image": 1,
        "svg-limit": 1,
        audio: 1,
        video: 2,
        "font-face-unusable": 1,
        "embedded:iframe": 1,
        "fixed-layout-size": 1,
        mystery: 1,
        zero: 0,
      }),
    ).toEqual([
      { category: "images", count: 3 },
      { category: "graphics", count: 2 },
      { category: "media", count: 3 },
      { category: "fonts", count: 1 },
      { category: "styles", count: 3 },
      { category: "embedded", count: 1 },
      { category: "pageSize", count: 1 },
      { category: "other", count: 1 },
    ]);
  });

  it("reports nothing for a fully shown chapter", () => {
    expect(summarizeLosses({})).toEqual([]);
  });
});

describe("removedTotal", () => {
  it("adds the active content removed by design", () => {
    expect(removedTotal({ script: 2, "form-control": 3 })).toBe(5);
    expect(removedTotal({})).toBe(0);
  });
});
