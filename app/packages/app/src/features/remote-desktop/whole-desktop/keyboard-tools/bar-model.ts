import {
  resolveTerminalVirtualKeyboardRows,
  type TerminalVirtualKeyboardControl,
} from "@/terminal/runtime/terminal-virtual-keyboard";
import { BASIC_KEYS, EDITING_KEYS, type KeyboardToolKey } from "./keys";
import type { KeyboardToolModifier } from "./types";

/**
 * The terminal's key bar rows, plus the two controls a remote desktop needs and a terminal
 * does not: Meta (the Windows key or Command) and the opener for the Keyboard tools sheet.
 */
export type DesktopKeyBarControl =
  | TerminalVirtualKeyboardControl
  | { type: "meta" }
  | { type: "tools" }
  /** Ctrl+Alt+Del. Drawn only when the computer said this device may send it. */
  | { type: "secureAttention" };

type TerminalModifier = "ctrl" | "alt" | "shift";

const MODIFIER_FOR_TERMINAL: Record<TerminalModifier, KeyboardToolModifier> = {
  ctrl: "Control",
  alt: "Alt",
  shift: "Shift",
};

export function remoteModifierFor(modifier: TerminalModifier): KeyboardToolModifier {
  return MODIFIER_FOR_TERMINAL[modifier];
}

const SPACE_KEY: KeyboardToolKey = { key: " ", code: "Space", label: "Space" };

/** The remote key that a terminal key bar button stands for. */
export function remoteKeyFor(button: { key: string }): KeyboardToolKey {
  if (button.key === SPACE_KEY.key) return SPACE_KEY;
  const known = BASIC_KEYS.find((key) => key.key === button.key);
  if (!known) throw new Error(`No remote key for ${button.key}`);
  return known;
}

export const REMOTE_PASTE_KEY: KeyboardToolKey = EDITING_KEYS.find((key) => key.key === "v")!;

/**
 * Paste asks the computer to paste its own clipboard. It uses the modifiers already chosen;
 * with none chosen it uses Command on a computer reported as macOS and Ctrl otherwise.
 */
export function pasteChord(
  selection: readonly KeyboardToolModifier[],
  hostPlatform?: string | null,
): readonly KeyboardToolModifier[] {
  if (selection.length > 0) return selection;
  return hostPlatform === "macos" ? ["Meta"] : ["Control"];
}

// Seven keys per row stay legible from a phone-width bar at default text size.
const SEVEN_KEY_MIN_WIDTH = 360;
const SEVEN_KEY_MAX_FONT_SCALE = 1.15;

function insertAfterShift(
  row: readonly DesktopKeyBarControl[],
  control: DesktopKeyBarControl,
): readonly DesktopKeyBarControl[] {
  const index = row.findIndex((entry) => entry.type === "modifier" && entry.modifier === "shift");
  if (index < 0) return [...row, control];
  return [...row.slice(0, index + 1), control, ...row.slice(index + 1)];
}

/**
 * Resolve the bar rows for the width the bar is drawn at. The terminal decides the base
 * layout (three columns, two rows or one wide row); Meta and Keyboard tools are added to it
 * without changing the order of the terminal's own keys.
 */
export function resolveDesktopKeyBarRows(input: {
  availableWidth: number;
  fontScale: number;
  canToggleKeyboard: boolean;
  /** The computer reported the secure-attention capability for this device. */
  secureAttention?: boolean;
}): readonly (readonly DesktopKeyBarControl[])[] {
  // Before the first measurement the bar draws the usual phone layout, so it never flashes
  // an extra row.
  const measured = input.availableWidth > 0;
  const base: readonly (readonly DesktopKeyBarControl[])[] = resolveTerminalVirtualKeyboardRows({
    isCompact: false,
    availableWidth: input.availableWidth,
  });
  const meta: DesktopKeyBarControl = { type: "meta" };
  const tools: DesktopKeyBarControl = { type: "tools" };
  let rows: readonly (readonly DesktopKeyBarControl[])[];
  if (base.length === 1) {
    rows = [[...insertAfterShift(base[0], meta), tools]];
  } else if (
    base.length === 2 &&
    (!measured || input.availableWidth >= SEVEN_KEY_MIN_WIDTH) &&
    input.fontScale <= SEVEN_KEY_MAX_FONT_SCALE
  ) {
    rows = [insertAfterShift(base[0], meta), [...base[1], tools]];
  } else {
    rows = [...base, [meta, tools]];
  }
  const withKeyboard = input.canToggleKeyboard
    ? rows
    : rows.map((row) => row.filter((control) => control.type !== "keyboardToggle"));
  // Its own last row, so the terminal's layout and every other key keep their places.
  return input.secureAttention
    ? [...withKeyboard, [{ type: "secureAttention" } as DesktopKeyBarControl]]
    : withKeyboard;
}

export function getDesktopKeyBarControlId(control: DesktopKeyBarControl): string {
  switch (control.type) {
    case "key":
      return `desktop-key-${control.button.id}`;
    case "modifier":
      return `desktop-key-${control.modifier}`;
    case "meta":
      return "desktop-key-meta";
    case "paste":
      return "desktop-key-paste";
    case "keyboardToggle":
      return "desktop-key-keyboard-toggle";
    case "tools":
      return "desktop-key-tools";
    case "secureAttention":
      return "desktop-key-secure-attention";
  }
}

/** On by default where the bar replaces the modal route; the opt-in rules elsewhere. */
export function resolveKeyBarEnabled(input: {
  bySize: boolean;
  hidden: boolean;
  optIn: boolean;
}): boolean {
  return input.bySize ? !input.hidden : input.optIn;
}
