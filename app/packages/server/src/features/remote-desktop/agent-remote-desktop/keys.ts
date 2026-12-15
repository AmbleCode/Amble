/**
 * The keys an agent may press on a controlled screen (ADR-0165 decision 7). Names map to physical
 * `KeyboardEvent.code` values; a name outside this table (power, eject, sleep, media keys and
 * anything unknown) is refused. The chord denylist is a guard rail, not a sandbox.
 */

export type AgentKeyModifier = "Control" | "Shift" | "Alt" | "Meta";

const NAMED_KEYS: Record<string, string> = {
  Enter: "Enter",
  Escape: "Escape",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Space: "Space",
  " ": "Space",
  ArrowUp: "ArrowUp",
  ArrowDown: "ArrowDown",
  ArrowLeft: "ArrowLeft",
  ArrowRight: "ArrowRight",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  "-": "Minus",
  "=": "Equal",
  ",": "Comma",
  ".": "Period",
  "/": "Slash",
};

export const AGENT_MODIFIER_CODES: Record<AgentKeyModifier, string> = {
  Control: "ControlLeft",
  Shift: "ShiftLeft",
  Alt: "AltLeft",
  Meta: "MetaLeft",
};

/** The physical code for an allowed key name, or null. */
export function agentKeyCode(key: string): string | null {
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return `Digit${key}`;
  if (/^F([1-9]|1[0-2])$/.test(key)) return key;
  return Object.hasOwn(NAMED_KEYS, key) ? NAMED_KEYS[key]! : null;
}

interface Chord {
  code: string;
  modifiers: readonly AgentKeyModifier[];
}

const WINDOWS_DENIED: readonly Chord[] = [
  { code: "KeyL", modifiers: ["Meta"] }, // lock
  { code: "Delete", modifiers: ["Control", "Alt"] }, // security screen, log out, task manager
  { code: "Escape", modifiers: ["Control", "Shift"] }, // task manager
  { code: "KeyR", modifiers: ["Meta"] }, // run dialog
  { code: "KeyX", modifiers: ["Meta"] }, // power menu
  { code: "F4", modifiers: ["Alt"] }, // quit, and shutdown from the desktop
];

const MAC_DENIED: readonly Chord[] = [
  { code: "KeyQ", modifiers: ["Control", "Meta"] }, // lock
  { code: "KeyQ", modifiers: ["Meta", "Shift"] }, // log out
  { code: "Escape", modifiers: ["Meta", "Alt"] }, // force quit
];

const OTHER_DENIED: readonly Chord[] = [...WINDOWS_DENIED, ...MAC_DENIED];

/** True when the chord, or a superset of a denied chord's modifiers, is on this OS's denylist. */
export function agentChordDenied(
  platform: string,
  code: string,
  modifiers: readonly AgentKeyModifier[],
): boolean {
  let denied = OTHER_DENIED;
  if (platform === "win32") denied = WINDOWS_DENIED;
  else if (platform === "darwin") denied = MAC_DENIED;
  return denied.some(
    (chord) => chord.code === code && chord.modifiers.every((held) => modifiers.includes(held)),
  );
}
