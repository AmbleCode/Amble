// Adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit-desktop,
// src/renderer/src/state/background.ts at snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: one background pick per device, glow has its own colour plus an optional
// colour per Bot (falling back to the Bot's avatar colour, then the app-wide glow; adapted from
// Hermes Conduit's GlowColors.tsx/glowColors.ts), the picture is a data URL on the device, dim and
// blur take 0 to 100, and drawing lives in layer.tsx.

/**
 * Settings > Appearance > Background: what's behind the app on this device. It keeps the choice,
 * the solid and gradient picks for dark and for light mode, and the picture's dim and blur. A
 * solid or gradient that fails the readability check is only previewed until the person applies
 * it anyway or picks a safer shade; the pick itself is never changed for them.
 */
import {
  READABLE,
  gradientReadability,
  isHex,
  pictureReadability,
  saferGradient,
  saferShade,
  solidReadability,
  type Hex,
  type Mode,
  type Readability,
} from "./contrast";

export type BackgroundKind = "none" | "glow" | "picture" | "solid" | "gradient";
export const BACKGROUND_KINDS: BackgroundKind[] = ["none", "glow", "picture", "solid", "gradient"];

export const DIM_MIN = 0;
export const DIM_MAX = 100;
export const BLUR_MAX = 100;

export interface SolidPick {
  color: Hex;
  /** "Apply anyway" was used on a pick below 4.5:1. Cleared by any change to the pick, or when it reaches 4.5:1. */
  acceptedLowContrast: boolean;
}
export interface GradientPick {
  from: Hex;
  to: Hex;
  /** CSS degrees, 0 to 360. */
  angle: number;
  acceptedLowContrast: boolean;
}
export interface PicturePick {
  /** The downscaled copy kept on this device, as a data URL; empty for none. */
  uri: string;
  /** How far the picture fades toward the app's own ground, in percent. */
  dim: number;
  blur: number;
  name: string;
  width: number;
  height: number;
  /** The brightest and darkest areas of the stored copy, for the readability check. */
  bright: Hex;
  dark: Hex;
}
export interface Background {
  kind: BackgroundKind;
  glow: Hex;
  /** Optional glow colour picked for one Bot; absent falls back to its avatar or `glow`. */
  botGlows: Record<string, Hex>;
  solid: Record<Mode, SolidPick>;
  gradient: Record<Mode, GradientPick>;
  picture: PicturePick;
}

export const DEFAULT_BACKGROUND: Background = {
  kind: "none",
  glow: "#7048E8",
  botGlows: {},
  solid: {
    dark: { color: "#1D2540", acceptedLowContrast: false },
    light: { color: "#E9EDF7", acceptedLowContrast: false },
  },
  gradient: {
    dark: { from: "#2A1F4D", to: "#1C3D5A", angle: 135, acceptedLowContrast: false },
    light: { from: "#D7E6FF", to: "#FFE3EC", angle: 135, acceptedLowContrast: false },
  },
  picture: {
    uri: "",
    dim: 70,
    blur: 10,
    name: "",
    width: 0,
    height: 0,
    bright: "#808080",
    dark: "#808080",
  },
};

// What's read from storage is checked here, once: a bad hex, an out-of-range number or a wrong
// type falls back to the default for that field.
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const color = (value: unknown, fallback: Hex): Hex =>
  typeof value === "string" && isHex(value) ? (value.toUpperCase() as Hex) : fallback;
const whole = (value: unknown, low: number, high: number, fallback: number): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(high, Math.max(low, Math.round(value)))
    : fallback;

/** A pick that reads needs no acceptance, so a flag left from a color that didn't is dropped. */
function settled<T extends { acceptedLowContrast: boolean }>(pick: T, read: Readability): T {
  return pick.acceptedLowContrast && read.worst >= READABLE
    ? { ...pick, acceptedLowContrast: false }
    : pick;
}

function solidPick(value: unknown, mode: Mode): SolidPick {
  const raw = record(value);
  const pick: SolidPick = {
    color: color(raw.color, DEFAULT_BACKGROUND.solid[mode].color),
    acceptedLowContrast: raw.acceptedLowContrast === true,
  };
  return settled(pick, solidReadability(pick.color, mode));
}

function gradientPick(value: unknown, mode: Mode): GradientPick {
  const raw = record(value);
  const fallback = DEFAULT_BACKGROUND.gradient[mode];
  const pick: GradientPick = {
    from: color(raw.from, fallback.from),
    to: color(raw.to, fallback.to),
    angle: whole(raw.angle, 0, 360, fallback.angle),
    acceptedLowContrast: raw.acceptedLowContrast === true,
  };
  return settled(pick, gradientReadability(pick.from, pick.to, mode));
}

function picturePick(value: unknown): PicturePick {
  const raw = record(value);
  const fallback = DEFAULT_BACKGROUND.picture;
  return {
    uri: typeof raw.uri === "string" && raw.uri.startsWith("data:image/") ? raw.uri : "",
    dim: whole(raw.dim, DIM_MIN, DIM_MAX, fallback.dim),
    blur: whole(raw.blur, 0, BLUR_MAX, fallback.blur),
    name: typeof raw.name === "string" ? raw.name : "",
    width: whole(raw.width, 0, Number.MAX_SAFE_INTEGER, 0),
    height: whole(raw.height, 0, Number.MAX_SAFE_INTEGER, 0),
    bright: color(raw.bright, fallback.bright),
    dark: color(raw.dark, fallback.dark),
  };
}

/** Whatever was stored, as a Background: bad fields take their defaults, numbers are held to their ranges. */
function botGlows(value: unknown): Record<string, Hex> {
  const raw = record(value);
  const result: Record<string, Hex> = {};
  for (const [id, hex] of Object.entries(raw)) {
    if (!id || id.length > 120 || Object.keys(result).length >= 64) continue;
    if (typeof hex === "string" && isHex(hex)) result[id] = hex.toUpperCase() as Hex;
  }
  return result;
}

export function normalizeBackground(value: unknown): Background {
  const raw = record(value);
  const solid = record(raw.solid);
  const gradient = record(raw.gradient);
  return {
    kind: BACKGROUND_KINDS.find((k) => k === raw.kind) ?? "none",
    glow: color(raw.glow, DEFAULT_BACKGROUND.glow),
    botGlows: botGlows(raw.botGlows),
    solid: { dark: solidPick(solid.dark, "dark"), light: solidPick(solid.light, "light") },
    gradient: {
      dark: gradientPick(gradient.dark, "dark"),
      light: gradientPick(gradient.light, "light"),
    },
    picture: picturePick(raw.picture),
  };
}

/** How the pick reads in `mode`: null for none, glow, and for a picture that hasn't been chosen. */
export function backgroundReadability(background: Background, mode: Mode): Readability | null {
  switch (background.kind) {
    case "solid":
      return solidReadability(background.solid[mode].color, mode);
    case "gradient": {
      const pick = background.gradient[mode];
      return gradientReadability(pick.from, pick.to, mode);
    }
    case "picture":
      return background.picture.uri
        ? pictureReadability(background.picture, background.picture.dim, mode)
        : null;
    default:
      return null;
  }
}

/** Whether the pick is drawn in `mode`: a solid or gradient must read, or have been kept with "Apply anyway". */
export function isApplied(background: Background, mode: Mode): boolean {
  if (background.kind === "glow") return true;
  const read = backgroundReadability(background, mode);
  if (!read) return false;
  if (background.kind === "picture") return true;
  const pick = background.kind === "solid" ? background.solid[mode] : background.gradient[mode];
  return read.level === "ok" || pick.acceptedLowContrast;
}

// Edits. Each returns a new Background; a change to a pick's colors or angle clears its "Apply anyway".

export const setKind = (background: Background, kind: BackgroundKind): Background => ({
  ...background,
  kind,
});

export function setGlow(background: Background, value: string): Background {
  return isHex(value) ? { ...background, glow: value.toUpperCase() as Hex } : background;
}

/** Picks a glow for one Bot, or clears it with null to go back to automatic. */
export function setBotGlow(
  background: Background,
  botId: string,
  value: string | null,
): Background {
  if (!botId || botId.length > 120) return background;
  if (value === null) {
    if (!Object.hasOwn(background.botGlows, botId)) return background;
    const next = { ...background.botGlows };
    delete next[botId];
    return { ...background, botGlows: next };
  }
  if (!isHex(value)) return background;
  const next = value.toUpperCase() as Hex;
  if (background.botGlows[botId] === next) return background;
  const entries = Object.entries(background.botGlows);
  if (!Object.hasOwn(background.botGlows, botId) && entries.length >= 64) return background;
  return { ...background, botGlows: { ...background.botGlows, [botId]: next } };
}

/** A Bot's glow: its picked colour, else its avatar colour, else the app-wide glow. */
export function glowForBot(
  background: Background,
  bot: { id: string; avatar?: { color?: string } } | null | undefined,
): Hex {
  if (!bot) return background.glow;
  const picked = background.botGlows[bot.id];
  if (picked) return picked;
  const avatar = bot.avatar?.color;
  if (typeof avatar === "string" && isHex(avatar)) return avatar.toUpperCase() as Hex;
  return background.glow;
}

export function setSolid(background: Background, mode: Mode, value: string): Background {
  if (!isHex(value)) return background;
  const next = value.toUpperCase() as Hex;
  // The same shade again is no change, so "Apply anyway" stays.
  if (next === background.solid[mode].color) return background;
  return {
    ...background,
    solid: { ...background.solid, [mode]: { color: next, acceptedLowContrast: false } },
  };
}

export function setGradient(
  background: Background,
  mode: Mode,
  change: { from?: string; to?: string; angle?: number },
): Background {
  const now = background.gradient[mode];
  const next: GradientPick = {
    from: change.from && isHex(change.from) ? (change.from.toUpperCase() as Hex) : now.from,
    to: change.to && isHex(change.to) ? (change.to.toUpperCase() as Hex) : now.to,
    angle: change.angle === undefined ? now.angle : whole(change.angle, 0, 360, now.angle),
    acceptedLowContrast: false,
  };
  // The same stops and angle again is no change, so "Apply anyway" stays.
  if (next.from === now.from && next.to === now.to && next.angle === now.angle) return background;
  return { ...background, gradient: { ...background.gradient, [mode]: next } };
}

export const swapGradient = (background: Background, mode: Mode): Background =>
  setGradient(background, mode, {
    from: background.gradient[mode].to,
    to: background.gradient[mode].from,
  });

export function setPicture(background: Background, change: Partial<PicturePick>): Background {
  return { ...background, picture: picturePick({ ...background.picture, ...change }) };
}

/** A pick whose picture can't be drawn any more: back to none, with the solid and gradient picks kept. */
export function withoutPicture(background: Background): Background {
  return {
    ...background,
    kind: background.kind === "picture" ? "none" : background.kind,
    picture: DEFAULT_BACKGROUND.picture,
  };
}

/** "Apply anyway": keeps the pick as it is and stops it being only a preview. Nothing to do for a pick that reads. */
export function applyAnyway(background: Background, mode: Mode): Background {
  if (background.kind === "solid") {
    const pick = background.solid[mode];
    return solidReadability(pick.color, mode).worst >= READABLE
      ? background
      : {
          ...background,
          solid: { ...background.solid, [mode]: { ...pick, acceptedLowContrast: true } },
        };
  }
  if (background.kind === "gradient") {
    const pick = background.gradient[mode];
    return gradientReadability(pick.from, pick.to, mode).worst >= READABLE
      ? background
      : {
          ...background,
          gradient: { ...background.gradient, [mode]: { ...pick, acceptedLowContrast: true } },
        };
  }
  return background;
}

/** What "Use a safer shade" would change the pick to; null for none, glow and picture. */
export function saferPick(
  background: Background,
  mode: Mode,
): { colors: Hex[]; read: Readability } | null {
  if (background.kind === "solid") {
    const safe = saferShade(background.solid[mode].color, mode);
    return { colors: [safe], read: solidReadability(safe, mode) };
  }
  if (background.kind === "gradient") {
    const pick = background.gradient[mode];
    const safe = saferGradient(pick.from, pick.to, mode);
    return { colors: [safe.from, safe.to], read: gradientReadability(safe.from, safe.to, mode) };
  }
  return null;
}

export function applySaferShade(background: Background, mode: Mode): Background {
  const safe = saferPick(background, mode);
  if (!safe) return background;
  return background.kind === "solid"
    ? setSolid(background, mode, safe.colors[0])
    : setGradient(background, mode, { from: safe.colors[0], to: safe.colors[1] });
}
