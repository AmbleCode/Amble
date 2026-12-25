import { describe, expect, test } from "vitest";
import { hexToRgb, orbUniformColors, ORB_SLOTS } from "./orb-colors";

describe("orb colours", () => {
  test("reads short and long hex and never throws on junk", () => {
    expect(hexToRgb("#fff")).toEqual([1, 1, 1]);
    expect(hexToRgb("#000000")).toEqual([0, 0, 0]);
    expect(hexToRgb("#ff0000")).toEqual([1, 0, 0]);
    expect(hexToRgb("nope")).toEqual([0, 0, 0]);
  });

  test("fills the five shader slots by repeating the last colour", () => {
    const palette = orbUniformColors(["#ff0000", "#00ff00", "#0000ff"]);
    expect(palette.count).toBe(3);
    expect(palette.slots).toHaveLength(ORB_SLOTS);
    expect(palette.slots[3]).toEqual(palette.slots[2]);
    expect(palette.slots[4]).toEqual(palette.slots[2]);
  });

  test("uses at most four colours and at least two", () => {
    expect(orbUniformColors(["#111111", "#222222", "#333333", "#444444", "#555555"]).count).toBe(4);
    expect(orbUniformColors(["#111111"]).count).toBe(2);
    expect(orbUniformColors([]).count).toBe(2);
  });
});
