// Colours for the orb renderers. The phone hands hex strings to react-native-magic-orb; the web
// draws the same shader itself and needs them as 0-1 channels in five fixed slots.

/** The shader has five colour slots; an orb uses two to four of them. */
export const ORB_SLOTS = 5;
export const MIN_ORB_COLORS = 2;
export const MAX_ORB_COLORS = 4;

export type Rgb = readonly [number, number, number];

/** Reads `#rgb` or `#rrggbb`. Anything else reads as black rather than throwing in a render. */
export function hexToRgb(hex: string): Rgb {
  let value = hex.trim().replace(/^#/, "");
  if (value.length === 3) {
    value = value
      .split("")
      .map((char) => char + char)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return [0, 0, 0];
  const channel = (offset: number) => parseInt(value.slice(offset, offset + 2), 16) / 255;
  return [channel(0), channel(2), channel(4)];
}

export interface OrbUniformColors {
  count: number;
  /** Five slots; unused slots repeat the last colour, as the phone's shader expects. */
  slots: readonly Rgb[];
}

export function orbUniformColors(colors: readonly string[]): OrbUniformColors {
  const used = colors.slice(0, MAX_ORB_COLORS);
  const list = used.length >= MIN_ORB_COLORS ? used : [used[0] ?? "#339999", used[0] ?? "#339999"];
  const slots = list.map(hexToRgb);
  while (slots.length < ORB_SLOTS) slots.push(slots[slots.length - 1]!);
  return { count: list.length, slots };
}
