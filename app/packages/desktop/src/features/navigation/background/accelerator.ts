// Global shortcut rules. Ported from Hermes Conduit Desktop, Copyright (c) 2026 Eric (MIT; see
// legal/third-party-notices.txt).

/** "Ctrl+Alt+Space" on Windows and Linux, where Alt+Space opens the window menu; Option+Space on a Mac. */
export function defaultQuickAskShortcut(platform: string = process.platform): string {
  return platform === "darwin" ? "Alt+Space" : "Ctrl+Alt+Space";
}

const MODIFIERS = new Set(["Ctrl", "Alt", "Shift", "Cmd", "Super"]);
const KEYS = new Set([
  "Space",
  "Tab",
  "Return",
  "Backspace",
  "Delete",
  "Insert",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Up",
  "Down",
  "Left",
  "Right",
  ..."-=[]\\;',./`",
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
  ...Array.from({ length: 24 }, (_, index) => `F${index + 1}`),
]);

/** Known modifiers and one known key, with more than Shift unless it is a function key. */
export function isQuickAskShortcut(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const parts = value.split("+");
  const key = parts.pop() ?? "";
  if (!KEYS.has(key)) return false;
  if (new Set(parts).size !== parts.length) return false;
  if (!parts.every((part) => MODIFIERS.has(part))) return false;
  return /^F\d+$/.test(key) || parts.some((part) => part !== "Shift");
}
