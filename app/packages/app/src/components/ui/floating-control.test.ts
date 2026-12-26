import { describe, expect, it } from "vitest";
import * as themeModule from "@/styles/theme";
import type { Theme } from "@/styles/theme";
import {
  floatingActionsClearance,
  floatingChrome,
  FLOATING_ACTION_BUTTON_CLEARANCE,
} from "./floating-control";

describe("floating action scroll clearance", () => {
  it("keeps the last diff line above Jump to file before and after feedback is added", () => {
    const jump = FLOATING_ACTION_BUTTON_CLEARANCE;
    const feedback = FLOATING_ACTION_BUTTON_CLEARANCE + 44;
    expect(floatingActionsClearance([jump, 0], 34)).toBe(94);
    expect(floatingActionsClearance([jump, feedback], 34)).toBe(198);
    expect(floatingActionsClearance([0, feedback], 34)).toBe(138);
    expect(floatingActionsClearance([jump, feedback], 0)).toBe(164);
    expect(floatingActionsClearance([0, 0], 34)).toBe(0);
  });
});

const themes = Object.entries(themeModule).filter(
  (entry): entry is [string, Theme] =>
    entry[0].endsWith("Theme") &&
    typeof entry[1] === "object" &&
    entry[1] !== null &&
    "colors" in entry[1] &&
    "shadow" in entry[1],
);

describe("floating island chrome", () => {
  it("covers the light theme and the dark themes", () => {
    const schemes = new Set(themes.map(([, theme]) => theme.colorScheme));
    expect(schemes).toEqual(new Set(["light", "dark"]));
  });

  it.each(themes)(
    "%s: the hairline takes the fill's colour, so no seam shows on any edge",
    (_name, theme) => {
      const chrome = floatingChrome(theme);
      expect(chrome.borderColor).toBe(chrome.backgroundColor);
      // An opaque fill: a translucent one would let the page show through as a lighter hairline.
      expect(chrome.backgroundColor).toMatch(/^#[0-9a-f]{6}$/i);
    },
  );

  it.each(themes)(
    "%s: the lift under an island is a dark shadow, never a light rim",
    (_name, theme) => {
      const { shadowColor } = theme.shadow.md;
      const alpha = shadowColor.match(/^rgba\(0,\s*0,\s*0,\s*[\d.]+\)$/);
      expect(alpha, `shadow.md colour ${shadowColor}`).not.toBeNull();
    },
  );
});
