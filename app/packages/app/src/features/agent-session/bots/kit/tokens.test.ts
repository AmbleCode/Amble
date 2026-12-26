import { describe, expect, it } from "vitest";
import type { PluginThemeContribution } from "@getpaseo/plugin";
import { buildPluginTheme } from "@/plugins/themes/palette";
import { THEME_OPTIONS, lightTheme, type Theme } from "@/styles/theme";
import { contrastRatio, mixHexColors } from "@/utils/color";
import {
  BOTS_ROLES,
  SHARED_SOURCE_COLORS,
  botsColor,
  botsColors,
  sharedSourceColor,
  type BotsRole,
} from "./tokens";

// The plugin palettes the app's own contrast test uses (`styles/theme-contrast.test.ts`).
const PLUGIN_PALETTES: PluginThemeContribution[] = [
  {
    id: "latte",
    name: "Catppuccin Latte",
    appearance: "light",
    colors: {
      background: "#eff1f5",
      foreground: "#4c4f69",
      raised: "#e6e9ef",
      control: "#dce0e8",
      border: "#ccd0da",
      accent: "#8839ef",
      mutedForeground: "#6c6f85",
      ring: "#9ca0b0",
    },
  },
  {
    id: "mocha",
    name: "Catppuccin Mocha",
    appearance: "dark",
    colors: {
      background: "#1e1e2e",
      foreground: "#cdd6f4",
      raised: "#313244",
      control: "#45475a",
      border: "#45475a",
      accent: "#cba6f7",
      mutedForeground: "#a6adc8",
      ring: "#6c7086",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    appearance: "light",
    colors: {
      background: "#fdf6e3",
      foreground: "#657b83",
      raised: "#eee8d5",
      control: "#eee8d5",
      border: "#e6e0cd",
      accent: "#cb4b16",
      mutedForeground: "#839496",
      ring: "#586e75",
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    appearance: "dark",
    colors: {
      background: "#002b36",
      foreground: "#839496",
      raised: "#073642",
      control: "#073642",
      border: "#073642",
      accent: "#268bd2",
      mutedForeground: "#586e75",
      ring: "#93a1a1",
    },
  },
];

const themes: Array<{ name: string; theme: Theme }> = [
  ...THEME_OPTIONS.flatMap((option) =>
    "theme" in option ? [{ name: option.name, theme: option.theme as Theme }] : [],
  ),
  ...PLUGIN_PALETTES.map((contribution) => ({
    name: `plugin ${contribution.name}`,
    theme: buildPluginTheme(contribution),
  })),
];

// Floors, by what the pair is.
const TEXT = 4.5; // Readable text (WCAG AA).
const FAINT_TEXT = 3; // Passive chrome and placeholders, never body text.
const CONTROL = 3; // A focus ring or a filled control against its surface (WCAG non-text).
const HAIRLINE = 1.05; // Amble's lines are quiet on purpose; they only have to be there.
const DISTINCT = 1.03; // Neighbouring surfaces must not merge.
const NEUTRAL_FILL = 1.2; // The quiet button fill against the page, as the app holds it.

const PAIRS: Array<[ink: BotsRole, ground: BotsRole, floor: number]> = [
  ...(["background", "card", "muted", "secondary", "frame", "popover"] as const).map(
    (ground) => ["foreground", ground, TEXT] as [BotsRole, BotsRole, number],
  ),
  ...(["background", "card", "muted", "frame"] as const).map(
    (ground) => ["muted-foreground", ground, TEXT] as [BotsRole, BotsRole, number],
  ),
  ["faint-foreground", "background", FAINT_TEXT],
  ["primary-foreground", "primary", TEXT],
  ...(["destructive", "success", "warning"] as const).flatMap((status) => [
    [status, "background", TEXT] as [BotsRole, BotsRole, number],
    [status, "card", TEXT] as [BotsRole, BotsRole, number],
    ["status-foreground", status, TEXT] as [BotsRole, BotsRole, number],
  ]),
  ["ring", "background", CONTROL],
  ["ring", "card", CONTROL],
  ["primary", "background", CONTROL],
  ["border", "background", HAIRLINE],
  ["border", "card", HAIRLINE],
  ["card", "background", DISTINCT],
  ["muted", "card", DISTINCT],
  ["secondary", "background", NEUTRAL_FILL],
];

// Pairs that fall short in a theme today. The themes are not changed here; each entry is a
// theme to fix. When a theme is fixed, its entry must go, and a new shortfall must be agreed.
const KNOWN_SHORTFALLS = [
  "claude: primary-foreground on primary",
  "ghostty: ring on card",
  "plugin Catppuccin Latte: faint-foreground on background",
  "plugin Catppuccin Latte: muted-foreground on background",
  "plugin Catppuccin Latte: muted-foreground on card",
  "plugin Catppuccin Latte: muted-foreground on frame",
  "plugin Catppuccin Latte: muted-foreground on muted",
  "plugin Catppuccin Latte: ring on background",
  "plugin Catppuccin Latte: ring on card",
  "plugin Catppuccin Mocha: destructive on card",
  "plugin Catppuccin Mocha: muted-foreground on muted",
  "plugin Catppuccin Mocha: ring on card",
  "plugin Solarized Dark: border on card",
  "plugin Solarized Dark: faint-foreground on background",
  "plugin Solarized Dark: foreground on card",
  "plugin Solarized Dark: foreground on muted",
  "plugin Solarized Dark: foreground on popover",
  "plugin Solarized Dark: foreground on secondary",
  "plugin Solarized Dark: muted on card",
  "plugin Solarized Dark: muted-foreground on background",
  "plugin Solarized Dark: muted-foreground on card",
  "plugin Solarized Dark: muted-foreground on frame",
  "plugin Solarized Dark: muted-foreground on muted",
  "plugin Solarized Dark: primary-foreground on primary",
  "plugin Solarized Light: faint-foreground on background",
  "plugin Solarized Light: foreground on background",
  "plugin Solarized Light: foreground on card",
  "plugin Solarized Light: foreground on frame",
  "plugin Solarized Light: foreground on muted",
  "plugin Solarized Light: foreground on popover",
  "plugin Solarized Light: foreground on secondary",
  "plugin Solarized Light: muted on card",
  "plugin Solarized Light: muted-foreground on background",
  "plugin Solarized Light: muted-foreground on card",
  "plugin Solarized Light: muted-foreground on frame",
  "plugin Solarized Light: muted-foreground on muted",
  "plugin Solarized Light: primary-foreground on primary",
];

const COLOR = /^(?:#[0-9a-f]{6}(?:[0-9a-f]{2})?|rgba?\([\d.,\s]+\))$/i;

/** What a token shows once painted over `ground`; the built-in themes' hairlines are translucent. */
function paintedOver(ground: string, token: string): string {
  if (!token.startsWith("rgba")) return token;
  const [r, g, b, alpha] = (token.match(/[\d.]+/g) ?? []).map(Number);
  const ink = `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  return mixHexColors(ground, ink, alpha);
}

/** `theme: ink on ground` for each pair below its floor in `theme`. */
function shortfallsIn({ name, theme }: { name: string; theme: Theme }): string[] {
  const colors = botsColors(theme);
  return PAIRS.filter(
    ([ink, ground, floor]) =>
      contrastRatio(paintedOver(colors[ground], colors[ink]), colors[ground]) < floor,
  ).map(([ink, ground]) => `${name}: ${ink} on ${ground}`);
}

describe.each(themes)("$name", ({ theme }) => {
  it("resolves every Bots role to a color", () => {
    for (const [role, color] of Object.entries(botsColors(theme))) {
      expect(color, role).toMatch(COLOR);
    }
  });
});

describe("Bots color roles", () => {
  it("meet their contrast floors in every theme, apart from the known shortfalls", () => {
    const shortfalls = themes.flatMap(shortfallsIn);
    expect(shortfalls.sort()).toEqual([...KNOWN_SHORTFALLS].sort());
  });

  it("read the theme they are given, so a scoped add-on theme overrides them", () => {
    const scoped = { colors: { ...lightTheme.colors, accent: "#123456", surface1: "#abcdef" } };
    expect(botsColor(scoped, "primary")).toBe("#123456");
    expect(botsColor(scoped, "card")).toBe("#abcdef");
    expect(botsColor(lightTheme, "primary")).toBe(lightTheme.colors.accent);
  });

  it("map shared screens' color names by what they mean, not by their spelling", () => {
    // In the shared screens' component library `accent` is the main action and `muted` is text.
    expect(SHARED_SOURCE_COLORS.accent).toBe("primary");
    expect(SHARED_SOURCE_COLORS.muted).toBe("muted-foreground");
    expect(SHARED_SOURCE_COLORS.fill).toBe("muted");
    expect(sharedSourceColor(lightTheme, "accent")).toBe(lightTheme.colors.accent);
    expect(sharedSourceColor(lightTheme, "muted")).toBe(lightTheme.colors.foregroundMuted);
    for (const role of Object.values(SHARED_SOURCE_COLORS)) {
      expect(Object.keys(BOTS_ROLES)).toContain(role);
    }
  });
});
