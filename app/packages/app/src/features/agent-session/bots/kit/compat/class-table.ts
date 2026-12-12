// The closed class table: every class name a shared Bots screen uses, resolved onto Amble's theme
// through the Bots roles and the app's scales (`bots/DESIGN.md` §3). Nothing outside
// `CLASS_TOKENS` resolves, and the only arbitrary values are the ones listed there; a new class in a
// copied screen fails `class-table.test.ts` until it is added here on purpose.
import type { TextStyle, ViewStyle } from "react-native";
import { hexColorWithAlpha, parseHexColor } from "@/utils/color";
import type { Theme } from "@/styles/theme";
import { botsColor, SHARED_SOURCE_COLORS, type SharedSourceColor } from "../tokens";

type ThemeScales = Pick<
  Theme,
  "colors" | "spacing" | "fontSize" | "fontWeight" | "borderRadius" | "borderWidth"
>;
/**
 * The layout, type and color properties emitted by the class table.
 * Keeping the shape to these keys makes it usable by both native views and Unistyles.
 */
export type ClassStyle = Pick<
  ViewStyle & TextStyle,
  | "alignItems"
  | "alignSelf"
  | "backgroundColor"
  | "borderBottomLeftRadius"
  | "borderBottomRightRadius"
  | "borderBottomWidth"
  | "borderColor"
  | "borderLeftWidth"
  | "borderRadius"
  | "borderRightWidth"
  | "borderTopLeftRadius"
  | "borderTopRightRadius"
  | "borderTopWidth"
  | "borderWidth"
  | "bottom"
  | "color"
  | "columnGap"
  | "flex"
  | "flexDirection"
  | "flexGrow"
  | "flexShrink"
  | "flexWrap"
  | "fontSize"
  | "fontWeight"
  | "gap"
  | "height"
  | "justifyContent"
  | "left"
  | "letterSpacing"
  | "lineHeight"
  | "margin"
  | "marginBottom"
  | "marginHorizontal"
  | "marginLeft"
  | "marginRight"
  | "marginTop"
  | "marginVertical"
  | "maxHeight"
  | "maxWidth"
  | "minHeight"
  | "minWidth"
  | "opacity"
  | "padding"
  | "paddingBottom"
  | "paddingHorizontal"
  | "paddingLeft"
  | "paddingRight"
  | "paddingTop"
  | "paddingVertical"
  | "right"
  | "rowGap"
  | "textAlign"
  | "textDecorationLine"
  | "top"
  | "width"
> & { overflow?: "hidden"; position?: "absolute" };
/** When a class applies: always, while pressed (`active:`), or while disabled (`disabled:`). */
export type ClassState = "rest" | "active" | "disabled";

/** Every class the shared screens use. */
export const CLASS_TOKENS: readonly string[] = [
  "-ml-2",
  "-ml-5",
  "-ml-6",
  "-mt-1",
  "-mx-4",
  "absolute",
  "active:bg-background",
  "active:bg-fill",
  "active:bg-foreground/5",
  "active:opacity-60",
  "active:opacity-80",
  "bg-accent",
  "bg-accent/5",
  "bg-background",
  "bg-background/60",
  "bg-border",
  "bg-danger",
  "bg-danger/10",
  "bg-fill",
  "bg-foreground",
  "bg-foreground/10",
  "bg-foreground/15",
  "bg-muted/40",
  "bg-sidebar-accent",
  "bg-success",
  "bg-success/10",
  "bg-surface",
  "bg-warning/10",
  "border",
  "border-2",
  "border-[4.5px]",
  "border-accent",
  "border-b",
  "border-background",
  "border-border",
  "border-danger/30",
  "border-focus",
  "border-foreground/10",
  "border-foreground/25",
  "border-foreground/40",
  "border-l-2",
  "border-r",
  "border-success",
  "border-t",
  "border-warning/30",
  "bottom-0",
  "disabled:opacity-100",
  "flex-1",
  "flex-grow",
  "flex-row",
  "flex-wrap",
  "font-bold",
  "font-medium",
  "font-normal",
  "font-semibold",
  "gap-0",
  "gap-0.5",
  "gap-1",
  "gap-1.5",
  "gap-10",
  "gap-2",
  "gap-2.5",
  "gap-3",
  "gap-4",
  "gap-5",
  "gap-6",
  "gap-7",
  "gap-x-4",
  "gap-y-1",
  "gap-y-4",
  "grow",
  "h-1",
  "h-1/2",
  "h-10",
  "h-11",
  "h-14",
  "h-2",
  "h-3",
  "h-4",
  "h-5",
  "h-8",
  "h-full",
  "h-px",
  "inset-0",
  "items-baseline",
  "items-center",
  "items-start",
  "items-stretch",
  "justify-between",
  "justify-center",
  "justify-end",
  "leading-4",
  "leading-5",
  "leading-6",
  "leading-[14px]",
  "leading-[18px]",
  "leading-[21px]",
  "leading-[22px]",
  "leading-[34px]",
  "leading-[40px]",
  "left-0",
  "left-2",
  "line-through",
  "max-h-36",
  "max-w-52",
  "max-w-72",
  "max-w-[160px]",
  "max-w-[440px]",
  "max-w-[480px]",
  "max-w-[85%]",
  "max-w-full",
  "mb-6",
  "min-h-10",
  "min-h-11",
  "min-h-14",
  "min-h-16",
  "min-h-6",
  "min-h-7",
  "min-h-[52px]",
  "min-w-0",
  "min-w-32",
  "min-w-[76px]",
  "ml-14",
  "ml-17",
  "ml-2.5",
  "ml-3",
  "ml-auto",
  "mt-0.5",
  "mt-1",
  "mt-1.5",
  "mt-2",
  "mt-2.5",
  "mt-3",
  "mt-8",
  "mx-2",
  "opacity-40",
  "opacity-50",
  "opacity-60",
  "opacity-70",
  "overflow-hidden",
  "p-3",
  "p-4",
  "pb-1",
  "pb-10",
  "pb-12",
  "pb-16",
  "pb-2",
  "pb-3",
  "pb-4",
  "pb-5",
  "pb-6",
  "pl-12",
  "pl-2",
  "pl-2.5",
  "pl-4",
  "pl-7",
  "pl-[22px]",
  "pr-1",
  "pr-3",
  "pr-4",
  "pt-0.5",
  "pt-1",
  "pt-1.5",
  "pt-2",
  "pt-3",
  "pt-4",
  "pt-5",
  "pt-6",
  "pt-7",
  "pt-[3px]",
  "px-0",
  "px-1",
  "px-1.5",
  "px-10",
  "px-2",
  "px-2.5",
  "px-3",
  "px-3.5",
  "px-4",
  "px-5",
  "px-6",
  "px-8",
  "py-0",
  "py-0.5",
  "py-1",
  "py-1.5",
  "py-10",
  "py-16",
  "py-2",
  "py-2.5",
  "py-3",
  "py-4",
  "py-5",
  "py-6",
  "py-[3px]",
  "right-0",
  "right-2",
  "rounded",
  "rounded-2xl",
  "rounded-3xl",
  "rounded-[10px]",
  "rounded-[3px]",
  "rounded-[5px]",
  "rounded-full",
  "rounded-lg",
  "rounded-md",
  "rounded-r-[4px]",
  "rounded-t-md",
  "rounded-xl",
  "self-center",
  "self-end",
  "self-start",
  "self-stretch",
  "shrink",
  "shrink-0",
  "size-10",
  "size-11",
  "size-12",
  "size-2",
  "size-2.5",
  "size-3.5",
  "size-4",
  "size-5",
  "size-6",
  "size-7",
  "size-8",
  "size-9",
  "text-2xl",
  "text-3xl",
  "text-[11px]",
  "text-[13px]",
  "text-[15px]",
  "text-[17px]",
  "text-[28px]",
  "text-background",
  "text-base",
  "text-center",
  "text-danger",
  "text-field-foreground",
  "text-foreground",
  "text-foreground/40",
  "text-lg",
  "text-muted",
  "text-right",
  "text-sm",
  "text-success",
  "text-warning",
  "text-xl",
  "text-xs",
  "top-0",
  "top-1/2",
  "tracking-tight",
  "tracking-widest",
  "underline",
  "w-1/2",
  "w-10",
  "w-20",
  "w-24",
  "w-28",
  "w-3",
  "w-36",
  "w-4",
  "w-5",
  "w-8",
  "w-84",
  "w-full",
  "w-px",
];

/** The arbitrary values the shared screens use, each mapped to the nearest Amble step. */
export const ARBITRARY_TOKENS: readonly string[] = CLASS_TOKENS.filter((token) =>
  token.includes("["),
);

const TOKENS = new Set(CLASS_TOKENS);

/** One Tailwind unit is 4px; the app's spacing scale has its own steps. */
const UNIT = 4;

/**
 * The step nearest `target`. Halfway between two steps, spacing and type take the larger (a row
 * keeps its room, text its size) and corners the smaller (cards stay `lg`).
 */
function nearest(values: readonly number[], target: number, tie: "up" | "down" = "up"): number {
  let best = values[0]!;
  for (const value of values) {
    const distance = Math.abs(value - target);
    const bestDistance = Math.abs(best - target);
    if (distance < bestDistance || (distance === bestDistance && (tie === "up") === value > best)) {
      best = value;
    }
  }
  return best;
}

/** The app's spacing step nearest a Tailwind spacing number. */
function space(theme: ThemeScales, amount: string): number {
  const px = Number(amount) * UNIT;
  return nearest(Object.values(theme.spacing), px);
}

/** A size in pixels or a fraction: `8` → 32, `1/2` → "50%", `full` → "100%", `px` → 1. */
function size(amount: string): number | `${number}%` {
  if (amount === "full") return "100%";
  if (amount === "px") return 1;
  const fraction = amount.match(/^(\d+)\/(\d+)$/);
  if (fraction) return `${(Number(fraction[1]) / Number(fraction[2])) * 100}%`;
  return Number(amount) * UNIT;
}

/** The value inside `[…]`: `13px` → 13, `85%` → "85%". */
function arbitrary(value: string): number | `${number}%` {
  if (value.endsWith("%")) return value as `${number}%`;
  return Number(value.replace(/px$/, ""));
}

/** A color with an alpha, from a hex or an `rgb()`/`rgba()` theme value. */
export function withAlpha(color: string, alpha: number): string {
  if (parseHexColor(color)) return hexColorWithAlpha(color, alpha);
  const channels = color.match(/^rgba?\(([^)]+)\)$/);
  if (!channels) return color;
  const [r, g, b, a = "1"] = channels[1]!.split(",").map((part) => part.trim());
  return `rgba(${r}, ${g}, ${b}, ${Number(a) * alpha})`;
}

/** A shared color name, with an optional `/opacity`, resolved in `theme`. */
export function sharedColor(theme: Pick<Theme, "colors">, value: string): string | undefined {
  const [name, opacity] = value.split("/");
  if (!name || !(name in SHARED_SOURCE_COLORS)) return undefined;
  const color = botsColor(theme, SHARED_SOURCE_COLORS[name as SharedSourceColor]);
  return opacity ? withAlpha(color, Number(opacity) / 100) : color;
}

const TYPE: Record<string, keyof Theme["fontSize"]> = {
  xs: "sm",
  sm: "base",
  base: "content",
  lg: "lg",
  xl: "xl",
  "2xl": "2xl",
  "3xl": "3xl",
};

const RADIUS: Record<string, keyof Theme["borderRadius"]> = {
  "": "base",
  md: "md",
  lg: "lg",
  xl: "xl",
  "2xl": "2xl",
  "3xl": "2xl",
  full: "full",
};

const LAYOUT: Record<string, ClassStyle> = {
  absolute: { position: "absolute" },
  "inset-0": { top: 0, right: 0, bottom: 0, left: 0 },
  "flex-1": { flex: 1 },
  "flex-row": { flexDirection: "row" },
  "flex-wrap": { flexWrap: "wrap" },
  "flex-grow": { flexGrow: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
  "shrink-0": { flexShrink: 0 },
  "items-baseline": { alignItems: "baseline" },
  "items-center": { alignItems: "center" },
  "items-start": { alignItems: "flex-start" },
  "items-stretch": { alignItems: "stretch" },
  "justify-between": { justifyContent: "space-between" },
  "justify-center": { justifyContent: "center" },
  "justify-end": { justifyContent: "flex-end" },
  "self-center": { alignSelf: "center" },
  "self-end": { alignSelf: "flex-end" },
  "self-start": { alignSelf: "flex-start" },
  "self-stretch": { alignSelf: "stretch" },
  "overflow-hidden": { overflow: "hidden" },
  "text-center": { textAlign: "center" },
  "text-right": { textAlign: "right" },
  underline: { textDecorationLine: "underline" },
  "line-through": { textDecorationLine: "line-through" },
  "ml-auto": { marginLeft: "auto" },
  "min-w-0": { minWidth: 0 },
  "max-w-full": { maxWidth: "100%" },
  "tracking-tight": { letterSpacing: -0.35 },
  "tracking-widest": { letterSpacing: 1.4 },
};

const SIDES: Record<string, (keyof ClassStyle)[]> = {
  p: ["padding"],
  px: ["paddingHorizontal"],
  py: ["paddingVertical"],
  pt: ["paddingTop"],
  pb: ["paddingBottom"],
  pl: ["paddingLeft"],
  pr: ["paddingRight"],
  m: ["margin"],
  mx: ["marginHorizontal"],
  my: ["marginVertical"],
  mt: ["marginTop"],
  mb: ["marginBottom"],
  ml: ["marginLeft"],
  mr: ["marginRight"],
  gap: ["gap"],
  "gap-x": ["columnGap"],
  "gap-y": ["rowGap"],
};

const DIMENSIONS: Record<string, (keyof ClassStyle)[]> = {
  w: ["width"],
  h: ["height"],
  size: ["width", "height"],
  "min-w": ["minWidth"],
  "min-h": ["minHeight"],
  "max-w": ["maxWidth"],
  "max-h": ["maxHeight"],
  top: ["top"],
  bottom: ["bottom"],
  left: ["left"],
  right: ["right"],
};

const BORDER_SIDES: Record<string, keyof ClassStyle> = {
  "": "borderWidth",
  t: "borderTopWidth",
  b: "borderBottomWidth",
  l: "borderLeftWidth",
  r: "borderRightWidth",
};

function fill(keys: (keyof ClassStyle)[], value: unknown): ClassStyle {
  return Object.fromEntries(keys.map((key) => [key, value])) as ClassStyle;
}

type Resolver = (theme: ThemeScales, name: string) => ClassStyle | undefined;

const spacingClass: Resolver = (theme, name) => {
  const match = name.match(
    /^(-?)(p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y)-(\[[^\]]+\]|[\d.]+)$/,
  );
  if (!match) return undefined;
  const [, negative, side, amount] = match;
  const value = amount!.startsWith("[")
    ? (arbitrary(amount!.slice(1, -1)) as number)
    : space(theme, amount!);
  return fill(SIDES[side!]!, negative ? -value : value);
};

const dimensionClass: Resolver = (_theme, name) => {
  const match = name.match(
    /^(w|h|size|min-w|min-h|max-w|max-h|top|bottom|left|right)-(\[[^\]]+\]|[\d.]+|\d+\/\d+|full|px)$/,
  );
  if (!match) return undefined;
  const [, dimension, amount] = match;
  const value = amount!.startsWith("[") ? arbitrary(amount!.slice(1, -1)) : size(amount!);
  return fill(DIMENSIONS[dimension!]!, value);
};

const typeClass: Resolver = (theme, name) => {
  let match = name.match(/^text-(xs|sm|base|lg|xl|2xl|3xl)$/);
  if (match) return { fontSize: theme.fontSize[TYPE[match[1]!]!] };
  match = name.match(/^text-\[(\d+)px\]$/);
  if (match) return { fontSize: nearest(Object.values(theme.fontSize), Number(match[1])) };
  match = name.match(/^leading-(\d+)$/);
  if (match) return { lineHeight: Number(match[1]) * UNIT };
  match = name.match(/^leading-\[(\d+)px\]$/);
  if (match) return { lineHeight: Number(match[1]) };
  match = name.match(/^font-(normal|medium|semibold|bold)$/);
  // Amble's weights: names of surfaces and groups are medium, everything else normal.
  if (match) return { fontWeight: theme.fontWeight[match[1] === "normal" ? "normal" : "medium"] };
  return undefined;
};

const CORNERS: Record<string, (keyof ClassStyle)[]> = {
  t: ["borderTopLeftRadius", "borderTopRightRadius"],
  r: ["borderTopRightRadius", "borderBottomRightRadius"],
  b: ["borderBottomLeftRadius", "borderBottomRightRadius"],
  l: ["borderTopLeftRadius", "borderBottomLeftRadius"],
};

const roundedClass: Resolver = (theme, name) => {
  const match = name.match(/^rounded(?:-(t|r|b|l))?(?:-(md|lg|xl|2xl|3xl|full|\[\d+px\]))?$/);
  if (!match) return undefined;
  const [, corner, step = ""] = match;
  const radius = step.startsWith("[")
    ? nearest(Object.values(theme.borderRadius), arbitrary(step.slice(1, -1)) as number, "down")
    : theme.borderRadius[RADIUS[step]!];
  return corner ? fill(CORNERS[corner]!, radius) : { borderRadius: radius };
};

const borderClass: Resolver = (theme, name) => {
  const match = name.match(/^border(?:-(t|b|l|r))?(?:-(2|\[[\d.]+px\]))?$/);
  if (!match) return undefined;
  const [, side = "", width] = match;
  let value: number = theme.borderWidth[1];
  if (width === "2") value = theme.borderWidth[2];
  else if (width) {
    value = nearest(Object.values(theme.borderWidth), arbitrary(width.slice(1, -1)) as number);
  }
  return { [BORDER_SIDES[side]!]: value };
};

const colorClass: Resolver = (theme, name) => {
  const opacity = name.match(/^opacity-(\d+)$/);
  if (opacity) return { opacity: Number(opacity[1]) / 100 };
  const match = name.match(/^(bg|text|border)-([a-z-]+(?:\/\d+)?)$/);
  const color = match ? sharedColor(theme, match[2]!) : undefined;
  if (!match || !color) return undefined;
  if (match[1] === "bg") return { backgroundColor: color };
  if (match[1] === "text") return { color };
  return { borderColor: color };
};

const RESOLVERS: Resolver[] = [
  (_theme, name) => LAYOUT[name],
  spacingClass,
  dimensionClass,
  typeClass,
  roundedClass,
  borderClass,
  colorClass,
];

/** The style one class (without its `active:`/`disabled:` prefix) gives in `theme`. */
function classStyle(theme: ThemeScales, name: string): ClassStyle | undefined {
  for (const resolve of RESOLVERS) {
    const style = resolve(theme, name);
    if (style) return style;
  }
  return undefined;
}

function split(token: string): { state: ClassState; name: string } {
  if (token.startsWith("active:")) return { state: "active", name: token.slice("active:".length) };
  if (token.startsWith("disabled:")) {
    return { state: "disabled", name: token.slice("disabled:".length) };
  }
  return { state: "rest", name: token };
}

/** The tokens in `className` that the closed table does not hold. */
export function unknownClasses(className: string | undefined): string[] {
  return (className ?? "").split(/\s+/).filter((token) => token && !TOKENS.has(token));
}

/** What one listed token resolves to in `theme`, or undefined when it is not in the table. */
export function resolveClassToken(
  theme: ThemeScales,
  token: string,
): { state: ClassState; style: ClassStyle } | undefined {
  if (!TOKENS.has(token)) return undefined;
  const { state, name } = split(token);
  const style = classStyle(theme, name);
  return style ? { state, style } : undefined;
}

/**
 * The style `className` gives in `theme` for a view in `state`. Later classes win where two set
 * the same thing. A class outside the table is reported once in development and draws nothing.
 */
export function resolveClassName(
  theme: ThemeScales,
  className: string | undefined,
  state: ClassState = "rest",
): ClassStyle {
  const style: ClassStyle = {};
  for (const token of (className ?? "").split(/\s+/)) {
    if (!token) continue;
    const resolved = resolveClassToken(theme, token);
    if (!resolved) {
      reportUnknown(token);
      continue;
    }
    if (resolved.state === "rest" || resolved.state === state) Object.assign(style, resolved.style);
  }
  return style;
}

const reported = new Set<string>();
function reportUnknown(token: string) {
  if (reported.has(token) || process.env.NODE_ENV === "production") return;
  reported.add(token);
  console.warn(`[bots] shared screen class is not in the class table: ${token}`);
}
