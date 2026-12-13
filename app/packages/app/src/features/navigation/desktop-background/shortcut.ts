// A key press read as a global shortcut, and how each system writes it. Ported from Hermes Conduit
// Desktop, Copyright (c) 2026 Eric (MIT; see legal/third-party-notices.txt).

/** KeyboardEvent.code to the accelerator's key, for keys that aren't a letter, a digit or F1 to F24. */
const CODES: Record<string, string> = {
  Space: "Space",
  Tab: "Tab",
  Enter: "Return",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Minus: "-",
  Equal: "=",
  BracketLeft: "[",
  BracketRight: "]",
  Backslash: "\\",
  Semicolon: ";",
  Quote: "'",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backquote: "`",
};

export type ShortcutPress = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"
>;

function keyName(event: ShortcutPress): string | null {
  // The number pad's keys aren't the top row's, and would not answer to the same registration.
  if (event.code.startsWith("Numpad")) return null;
  // The letter the layout types; Option on a Mac types a symbol, so then the key's place.
  if (/^[a-z0-9]$/i.test(event.key)) return event.key.toUpperCase();
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3);
  if (/^Digit\d$/.test(event.code)) return event.code.slice(5);
  if (/^F\d{1,2}$/.test(event.code)) return event.code;
  return CODES[event.code] ?? null;
}

/** Null while only modifiers are down, or when typing could set the shortcut off. */
export function shortcutFromEvent(event: ShortcutPress, mac: boolean): string | null {
  const key = keyName(event);
  if (!key) return null;
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push(mac ? "Cmd" : "Super");
  const holdsModifier = parts.some((part) => part !== "Shift");
  if (!holdsModifier && !/^F\d+$/.test(key)) return null;
  return [...parts, key].join("+");
}

const MAC_GLYPHS: Record<string, string> = {
  Ctrl: "⌃",
  Alt: "⌥",
  Shift: "⇧",
  Cmd: "⌘",
  Super: "⌘",
  Return: "↩",
  Up: "↑",
  Down: "↓",
  Left: "←",
  Right: "→",
};

/** "⌥Space" on a Mac, "Ctrl+Alt+Space" elsewhere. */
export function shortcutLabel(accelerator: string, platform: string): string {
  const parts = accelerator.split("+");
  if (platform === "darwin") return parts.map((part) => MAC_GLYPHS[part] ?? part).join("");
  return parts
    .map((part) => {
      if (part === "Super" || part === "Cmd") return platform === "win32" ? "Win" : "Super";
      return part === "Return" ? "Enter" : part;
    })
    .join("+");
}
