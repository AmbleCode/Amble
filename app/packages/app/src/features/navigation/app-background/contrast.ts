// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/backgroundContrast.ts and state/appearance.ts at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: Amble's text and ground colours; the colour helpers it needs are in this file.

/**
 * The readability check behind Settings > Appearance > Background: the WCAG contrast of the
 * app's text and secondary text against what a background puts behind it, in the mode it's drawn
 * in. A solid is one color; a gradient is its worst sampled stop; a picture is its brightest area
 * under light text and its darkest under dark text, once dimmed. Three levels: ok (4.5:1 and up,
 * WCAG AA), amber (3 to 4.5) and red (under 3). A safer shade keeps a color's hue and saturation
 * and moves its lightness just far enough to read. Pure, so it's tested on its own.
 */
export type Mode = "dark" | "light";
export type Level = "ok" | "amber" | "red";
export type RGB = [number, number, number];
export type Hex = `#${string}`;

export const isHex = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);

export const parseHex = (value: string): RGB =>
  [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as RGB;

export const hex = (color: readonly number[]): Hex =>
  `#${color
    .map((v) =>
      Math.round(Math.min(1, Math.max(0, v)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

export function luminance([r, g, b]: RGB): number {
  const linear = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrast(a: RGB, b: RGB): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

export function hsl([r, g, b]: RGB): [number, number, number] {
  const high = Math.max(r, g, b);
  const low = Math.min(r, g, b);
  const lightness = (high + low) / 2;
  const delta = high - low;
  if (delta <= 0) return [0, 0, lightness];
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue = high === r ? (g - b) / delta : high === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  hue *= 60;
  if (hue < 0) hue += 360;
  return [hue, saturation, lightness];
}

export function fromHsl(hue: number, saturation: number, lightness: number): RGB {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    return lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

/** `color` with its lightness moved one way until `ok` accepts it. */
function adjusted(color: RGB, lighter: boolean, ok: (color: RGB) => boolean): RGB {
  const [h, s, l] = hsl(color);
  if (ok(color)) return color;
  for (let step = 1; step <= 200; step++) {
    const next = fromHsl(h, s, Math.min(1, Math.max(0, l + ((lighter ? 1 : -1) * step) / 200)));
    if (ok(next)) return next;
  }
  return lighter ? [1, 1, 1] : [0, 0, 0];
}

export const READABLE = 4.5;
const HARD = 3;

export const levelOf = (ratio: number): Level =>
  ratio >= READABLE ? "ok" : ratio >= HARD ? "amber" : "red";

/** A ratio as shown: cut, not rounded, to one decimal, so "4.5" is never shown for 4.46. */
export const showRatio = (ratio: number) => (Math.floor(ratio * 10 + 1e-9) / 10).toFixed(1);

/** The default themes' text and secondary text; a test fails when these drift from the theme. */
export const INK: Record<Mode, { text: Hex; secondary: Hex }> = {
  dark: { text: "#f2f2f0", secondary: "#b0b0ac" },
  light: { text: "#1a1a1e", secondary: "#62625e" },
};

/** The app's own ground in each mode (surface0): what a picture is dimmed toward. */
export const GROUND_HEX: Record<Mode, Hex> = { dark: "#141618", light: "#ffffff" };

export interface Readability {
  text: number;
  secondary: number;
  /** The lower of the two: what the level is judged by. */
  worst: number;
  level: Level;
  /** Which of the two is lower. */
  weakest: "text" | "secondary";
}

/** The lowest contrast of text and secondary text over each of `grounds`. */
export function readability(grounds: RGB[], mode: Mode): Readability {
  let text = Infinity;
  let secondary = Infinity;
  for (const ground of grounds) {
    text = Math.min(text, contrast(parseHex(INK[mode].text), ground));
    secondary = Math.min(secondary, contrast(parseHex(INK[mode].secondary), ground));
  }
  const worst = Math.min(text, secondary);
  return {
    text,
    secondary,
    worst,
    level: levelOf(worst),
    weakest: secondary <= text ? "secondary" : "text",
  };
}

/** A gradient's stops (straight sRGB between the two colors), the ends included. */
export function gradientStops(from: RGB, to: RGB, count = 101): RGB[] {
  return Array.from({ length: count }, (_, i) => {
    const at = i / (count - 1);
    return from.map((v, k) => v + (to[k] - v) * at) as RGB;
  });
}

export const solidReadability = (color: string, mode: Mode) => readability([parseHex(color)], mode);
export const gradientReadability = (from: string, to: string, mode: Mode) =>
  readability(gradientStops(parseHex(from), parseHex(to)), mode);

interface Areas {
  bright: string;
  dark: string;
}

/** The picture's worst area after `dim` percent of the app's ground is laid over it. */
function dimmed(areas: Areas, dim: number, mode: Mode): RGB {
  const area = parseHex(mode === "dark" ? areas.bright : areas.dark);
  const ground = parseHex(GROUND_HEX[mode]);
  const at = dim / 100;
  return area.map((v, k) => v * (1 - at) + ground[k] * at) as RGB;
}

/** That worst area as a color: what the readability samples are drawn on. */
export const pictureGround = (areas: Areas, dim: number, mode: Mode) =>
  hex(dimmed(areas, dim, mode));

export const pictureReadability = (areas: Areas, dim: number, mode: Mode) =>
  readability([dimmed(areas, dim, mode)], mode);

/** The least dim, from `from` up to `limit`, at which a picture reads; null when even `limit` doesn't. */
export function dimToRead(areas: Areas, mode: Mode, from: number, limit: number): number | null {
  for (let dim = from; dim <= limit; dim++)
    if (pictureReadability(areas, dim, mode).worst >= READABLE) return dim;
  return null;
}

/** A color as it will be stored and drawn: to 8 bits a channel. */
const quantized = (color: RGB): RGB => parseHex(hex(color));
const asHex = (color: RGB) => hex(color).toUpperCase() as Hex;

const reads = (mode: Mode) => (ground: RGB) =>
  readability([quantized(ground)], mode).worst >= READABLE;

/** `color` with its lightness moved, away from the text's, until it reads. */
export function saferShade(color: string, mode: Mode): Hex {
  return asHex(adjusted(parseHex(color), mode === "light", reads(mode)));
}

/** A gradient's two colors, each made to read, then both moved on together until the worst stop between them reads too. */
export function saferGradient(from: string, to: string, mode: Mode): { from: Hex; to: Hex } {
  const ends = [from, to].map((color) => parseHex(saferShade(color, mode)));
  const shift = (color: RGB, by: number): RGB => {
    const [h, s, l] = hsl(color);
    return fromHsl(h, s, Math.min(1, Math.max(0, l + (mode === "light" ? by : -by))));
  };
  for (let by = 0; by <= 1; by += 0.005) {
    const pair = ends.map((color) => quantized(shift(color, by))) as [RGB, RGB];
    if (readability(gradientStops(pair[0], pair[1]), mode).worst >= READABLE)
      return { from: asHex(pair[0]), to: asHex(pair[1]) };
  }
  return mode === "light" ? { from: "#FFFFFF", to: "#FFFFFF" } : { from: "#000000", to: "#000000" };
}

/** The gradient presets, each with a pair for each mode; every one reads in its mode (Deep sea's dark end is a shade darker than Hermes', for Amble's secondary text). */
export const GRADIENT_PRESETS: {
  id: "dusk" | "deepSea" | "forest" | "plum" | "slate";
  dark: [Hex, Hex];
  light: [Hex, Hex];
}[] = [
  { id: "dusk", dark: ["#2A1F4D", "#1C3D5A"], light: ["#D7E6FF", "#FFE3EC"] },
  { id: "deepSea", dark: ["#0F2C44", "#11454F"], light: ["#D4EEF5", "#E3F1FF"] },
  { id: "forest", dark: ["#14301F", "#2B4A2E"], light: ["#DDF0DC", "#F2F7DA"] },
  { id: "plum", dark: ["#3A1F3F", "#5A2A4A"], light: ["#EBD9F2", "#FBE0EC"] },
  { id: "slate", dark: ["#23272F", "#3A4252"], light: ["#E2E6EE", "#F3F4F8"] },
];

/** Solid shades that read in each mode: the row under the color field. */
export const SAFE_SHADES: Record<Mode, Hex[]> = {
  dark: ["#1E2633", "#1D2540", "#2A1F4D", "#173324", "#3A1F2B", "#1F2A5A"],
  light: ["#F5F5F7", "#E9EDF7", "#EFE9F8", "#E6F2EA", "#F8EAEA", "#EAF0FF"],
};
