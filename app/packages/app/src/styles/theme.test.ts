// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import { hexColorWithAlpha } from "@/utils/color";
import {
  darkNikusTheme,
  darkPureBlackTheme,
  darkTheme,
  darkForestTheme,
  darkTealTheme,
  darkPlumTheme,
  darkRoseTheme,
  FONT_SIZE,
  getNextThemePreference,
  lightTheme,
  THEME_OPTIONS,
} from "./theme";

describe("Typography scale", () => {
  it("names 14px as the default interface tier", () => {
    expect(FONT_SIZE).toEqual({
      code: 12,
      content: 15,
      sm: 12,
      base: 14,
      lg: 16,
      xl: 18,
      "2xl": 20,
      "3xl": 22,
      "4xl": 26,
    });
  });
});

describe("Theme catalog", () => {
  it("owns the picker and shortcut order", () => {
    expect(THEME_OPTIONS.map((option) => option.name)).toEqual([
      "light",
      "dark",
      "auto",
      "zinc",
      "midnight",
      "claude",
      "ghostty",
      "nikus",
      "pureBlack",
      "forest",
      "teal",
      "plum",
      "rose",
    ]);
    expect(getNextThemePreference("dark")).toBe("auto");
    expect(getNextThemePreference("pureBlack")).toBe("forest");
    expect(getNextThemePreference("rose")).toBe("light");
  });
});

describe("Pure black theme", () => {
  it("uses a pure black application and terminal background", () => {
    expect(darkPureBlackTheme.colors.surface0).toBe("#000000");
    expect(darkPureBlackTheme.colors.background).toBe("#000000");
    expect(darkPureBlackTheme.colors.terminal.background).toBe("#000000");
  });

  it("uses Amble's restrained blue accent", () => {
    expect(darkPureBlackTheme.colors.accent).toBe("#326b9e");
    expect(darkPureBlackTheme.colors.accentBright).toBe("#91bee8");
  });

  it("steps its sidebar and page hover/selection off black and lifts surface3/surface4", () => {
    expect(darkPureBlackTheme.colors.surface1).toBe("#0a0a0a");
    expect(darkPureBlackTheme.colors.surface3).toBe("#303030");
    expect(darkPureBlackTheme.colors.surface4).toBe("#454545");
    expect(darkPureBlackTheme.colors.surfaceHover).toBe("#111111");
    expect(darkPureBlackTheme.colors.surfaceSelected).toBe("#1d1d1d");
    expect(darkPureBlackTheme.colors.surfaceSidebar).toBe("#000000");
    expect(darkPureBlackTheme.colors.surfaceSidebarHover).toBe("#111111");
    expect(darkPureBlackTheme.colors.surfaceSidebarSelected).toBe("#1d1d1d");
  });

  it("keeps ANSI black output readable on its zero-luminance terminal background", () => {
    expect(darkPureBlackTheme.colors.terminal.black).toBe("#595959");
    expect(darkPureBlackTheme.colors.terminal.brightBlack).toBe("#8a8a8a");
  });
});

describe("Nikus theme", () => {
  it("uses warm charcoal surfaces, warm cream text, and muted gold accent with dark foreground", () => {
    expect(darkNikusTheme.colors.surface0).toBe("#222222");
    expect(darkNikusTheme.colors.surface1).toBe("#262626");
    expect(darkNikusTheme.colors.surfaceSidebar).toBe("#222222");
    expect(darkNikusTheme.colors.foreground).toBe("#dad7cb");
    expect(darkNikusTheme.colors.foregroundMuted).toBe("#9b968c");
    expect(darkNikusTheme.colors.border).toMatch(/^rgba\(/);
    expect(darkNikusTheme.colors.accent).toBe("#e1cd81");
    expect(darkNikusTheme.colors.accentForeground).toBe("#1e1d1b");
  });
});

// Hover and selected are derived from the sidebar color. The values the default themes had when
// they were picked by eye are the reference: derivation lands within a few RGB units of them.
describe("Sidebar interaction surfaces", () => {
  function expectWithin(actual: string, expected: string, units: number) {
    const channels = (hex: string) =>
      [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    const expectedChannels = channels(expected);
    channels(actual).forEach((channel, index) => {
      expect(Math.abs(channel - expectedChannels[index])).toBeLessThanOrEqual(units);
    });
  }

  it("keeps Light hover and selection where they were", () => {
    expectWithin(lightTheme.colors.surfaceSidebarHover, "#e4e4e7", 3);
    expectWithin(lightTheme.colors.surfaceSidebarSelected, "#d4d4d8", 3);
  });

  it("keeps Dark hover and selection where they were", () => {
    expectWithin(darkTheme.colors.surfaceSidebarHover, "#1e2120", 2);
    expectWithin(darkTheme.colors.surfaceSidebarSelected, "#272a29", 2);
  });

  it("derives Light and Dark page hover and selection states", () => {
    expectWithin(lightTheme.colors.surfaceHover, "#f3f3f4", 2);
    expectWithin(lightTheme.colors.surfaceSelected, "#e9e9eb", 2);
    expectWithin(darkTheme.colors.surfaceHover, "#222423", 1);
    expectWithin(darkTheme.colors.surfaceSelected, "#2b2d2c", 1);
  });
});

describe("Built-in light theme", () => {
  it("preserves its authored aliases and terminal contrast through the semantic builder", () => {
    expect(lightTheme.colors).toMatchObject({
      primary: "#18181b",
      primaryForeground: "#fafafa",
      destructiveForeground: "#ffffff",
      terminal: {
        black: "#1a1a1e",
        brightBlack: "#3f3f46",
      },
    });
  });
});

describe("Accent tint", () => {
  it("derives a translucent accent surface from each theme's own accent hex", () => {
    for (const theme of [lightTheme, darkTheme, darkPureBlackTheme]) {
      expect(theme.colors.accentTint).toBe(hexColorWithAlpha(theme.colors.accent, 0.08));
    }
  });
});

// Readable labels and action text must survive the shared palette change.
function luminance(hex: string) {
  const channels = hex.match(/[a-f0-9]{2}/gi)!.map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0]! + 0.05) / (values[1]! + 0.05);
}

describe("Additional colour palettes", () => {
  for (const [name, theme] of [
    ["forest", darkForestTheme],
    ["teal", darkTealTheme],
    ["plum", darkPlumTheme],
    ["rose", darkRoseTheme],
  ] as const) {
    it(`${name} keeps labels, action text and focus visible on working surfaces`, () => {
      for (const surface of [
        theme.colors.surfaceSidebar,
        theme.colors.surface0,
        theme.colors.surface1,
        theme.colors.surface2,
        theme.colors.surface3,
      ]) {
        expect(contrast(theme.colors.foreground, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.colors.foregroundMuted, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.colors.accentBright, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.colors.ring, surface)).toBeGreaterThanOrEqual(3);
      }
      expect(contrast(theme.colors.accentForeground, theme.colors.accent)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(contrast(theme.colors.successForeground, theme.colors.success)).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrast(theme.colors.terminal.black, theme.colors.terminal.background),
      ).toBeGreaterThanOrEqual(3);
      expect(theme.colors.surfaceSidebarSelected).not.toBe(theme.colors.surfaceSidebar);
      expect(theme.colors.terminal.background).toBe(theme.colors.surface0);
      expect(theme.colors.syntax).toEqual(darkTheme.colors.syntax);
      for (const token of [
        "statusSuccess",
        "statusDanger",
        "statusWarning",
        "statusMerged",
        "statusDotRunning",
        "diffAddition",
        "diffDeletion",
        "destructive",
      ] as const) {
        expect(theme.colors[token]).toBe(darkTheme.colors[token]);
      }
    });
  }
});

describe("Amble default palette accessibility", () => {
  for (const [name, theme] of [
    ["dark", darkTheme],
    ["light", lightTheme],
  ] as const) {
    it(`${name} keeps navigation labels and action text readable`, () => {
      for (const surface of [
        theme.colors.surfaceSidebar,
        theme.colors.surface0,
        theme.colors.surface2,
      ]) {
        expect(contrast(theme.colors.foreground, surface)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(theme.colors.foregroundMuted, surface)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(theme.colors.accentForeground, theme.colors.accent)).toBeGreaterThanOrEqual(
        4.5,
      );
    });
  }
});
