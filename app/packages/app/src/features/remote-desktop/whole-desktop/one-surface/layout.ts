import type { KeyboardToolKey } from "../keyboard-tools/keys";
import type { KeyboardToolModifier } from "../keyboard-tools/types";

export type SurfaceControl =
  | { type: "key"; id: string; label: string; key: KeyboardToolKey; name?: SurfaceName }
  | { type: "modifier"; id: string; label: string; modifier: KeyboardToolModifier }
  | { type: "tools"; id: string; label: string };
export type SurfaceName = "space" | "backspace" | "enter" | "shift" | "ctrl" | "alt" | "meta";
export interface SurfaceKey {
  control: SurfaceControl;
  /** Relative width inside its row. */
  weight: number;
}
export type SurfaceRow = readonly SurfaceKey[];

const letter = (char: string): SurfaceKey => ({
  weight: 1,
  control: {
    type: "key",
    id: `surface-key-${char}`,
    label: char,
    key: { key: char, code: `Key${char.toUpperCase()}`, label: char },
  },
});
const digit = (char: string): SurfaceKey => ({
  weight: 1,
  control: {
    type: "key",
    id: `surface-key-${char}`,
    label: char,
    key: { key: char, code: `Digit${char}`, label: char },
  },
});
const named = (
  id: string,
  label: string,
  key: KeyboardToolKey,
  weight = 1,
  name?: SurfaceName,
): SurfaceKey => ({ weight, control: { type: "key", id: `surface-key-${id}`, label, key, name } });
const modifier = (m: KeyboardToolModifier, label: string): SurfaceKey => ({
  weight: 1.2,
  control: { type: "modifier", id: `surface-key-${m.toLowerCase()}`, label, modifier: m },
});

const row = (chars: string, make: (char: string) => SurfaceKey) => [...chars].map(make);

/** Control keys, digits, three letter rows and a bottom row; Meta and More cover the rest. */
export const SURFACE_ROWS: readonly SurfaceRow[] = [
  [
    named("escape", "Esc", { key: "Escape", code: "Escape", label: "Esc" }),
    named("tab", "Tab", { key: "Tab", code: "Tab", label: "Tab" }),
    named("left", "←", { key: "ArrowLeft", code: "ArrowLeft", label: "←" }),
    named("up", "↑", { key: "ArrowUp", code: "ArrowUp", label: "↑" }),
    named("down", "↓", { key: "ArrowDown", code: "ArrowDown", label: "↓" }),
    named("right", "→", { key: "ArrowRight", code: "ArrowRight", label: "→" }),
    { weight: 1.4, control: { type: "tools", id: "surface-key-tools", label: "More" } },
  ],
  row("1234567890", digit),
  row("qwertyuiop", letter),
  [
    ...row("asdfghjkl", letter),
    named("enter", "↵", { key: "Enter", code: "Enter", label: "Enter" }, 1.4, "enter"),
  ],
  [
    modifier("Shift", "Shift"),
    ...row("zxcvbnm", letter),
    named(
      "backspace",
      "⌫",
      { key: "Backspace", code: "Backspace", label: "Backspace" },
      1.4,
      "backspace",
    ),
  ],
  [
    modifier("Control", "Ctrl"),
    modifier("Alt", "Alt"),
    modifier("Meta", "Meta"),
    named("space", "Space", { key: " ", code: "Space", label: "Space" }, 5, "space"),
  ],
];

/** Which key lies under a point on a surface of the given size, or null outside every key. */
export function surfaceKeyAt(
  rows: readonly SurfaceRow[],
  size: { width: number; height: number },
  point: { x: number; y: number },
): SurfaceKey | null {
  if (
    !(size.width > 0 && size.height > 0) ||
    !(point.x >= 0 && point.y >= 0 && point.x < size.width && point.y < size.height)
  )
    return null;
  const rowIndex = Math.min(rows.length - 1, Math.floor((point.y / size.height) * rows.length));
  const keys = rows[rowIndex];
  const total = keys.reduce((sum, key) => sum + key.weight, 0);
  let edge = 0;
  for (const key of keys) {
    edge += (key.weight / total) * size.width;
    if (point.x < edge) return key;
  }
  return keys.at(-1) ?? null;
}
