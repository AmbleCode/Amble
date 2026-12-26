/**
 * `KeyboardEvent.code` (W3C UI Events, physical key) to Linux evdev key number.
 *
 * COMPAT(keyCode): a viewer that sends no code keeps the key-name table in
 * `linux-portal-input.ts`. A code this table cannot place is ignored and the
 * key name is used instead; a code is never guessed. The compositor applies the
 * host's own keyboard layout to the physical key, which is what a remote
 * keyboard should do.
 *
 * The numbers are the Linux input ABI (`linux/input-event-codes.h`), which the
 * kernel documents as stable for user space; they are facts about that
 * interface, not copied source. The code names come from the W3C UI Events
 * code specification. Nothing here is derived from Moonlight, Sunshine or
 * Apollo (GPLv3).
 */
const LETTERS = "qwertyuiop".split("");
const HOME_ROW = "asdfghjkl".split("");
const BOTTOM_ROW = "zxcvbnm".split("");

function buildTable(): Readonly<Record<string, number>> {
  const table: Record<string, number> = {
    Escape: 1,
    Minus: 12,
    Equal: 13,
    Backspace: 14,
    Tab: 15,
    BracketLeft: 26,
    BracketRight: 27,
    Enter: 28,
    ControlLeft: 29,
    Semicolon: 39,
    Quote: 40,
    Backquote: 41,
    ShiftLeft: 42,
    Backslash: 43,
    Comma: 51,
    Period: 52,
    Slash: 53,
    ShiftRight: 54,
    NumpadMultiply: 55,
    AltLeft: 56,
    Space: 57,
    CapsLock: 58,
    NumLock: 69,
    ScrollLock: 70,
    Numpad7: 71,
    Numpad8: 72,
    Numpad9: 73,
    NumpadSubtract: 74,
    Numpad4: 75,
    Numpad5: 76,
    Numpad6: 77,
    NumpadAdd: 78,
    Numpad1: 79,
    Numpad2: 80,
    Numpad3: 81,
    Numpad0: 82,
    NumpadDecimal: 83,
    IntlBackslash: 86,
    IntlRo: 89,
    F11: 87,
    F12: 88,
    IntlYen: 124,
    NumpadEnter: 96,
    ControlRight: 97,
    NumpadDivide: 98,
    PrintScreen: 99,
    AltRight: 100,
    Home: 102,
    ArrowUp: 103,
    PageUp: 104,
    ArrowLeft: 105,
    ArrowRight: 106,
    End: 107,
    ArrowDown: 108,
    PageDown: 109,
    Insert: 110,
    Delete: 111,
    NumpadEqual: 117,
    NumpadComma: 121,
    Pause: 119,
    MetaLeft: 125,
    MetaRight: 126,
    ContextMenu: 127,
  };
  for (let digit = 1; digit <= 9; digit += 1) table[`Digit${digit}`] = digit + 1;
  table.Digit0 = 11;
  LETTERS.forEach((letter, index) => {
    table[`Key${letter.toUpperCase()}`] = 16 + index;
  });
  HOME_ROW.forEach((letter, index) => {
    table[`Key${letter.toUpperCase()}`] = 30 + index;
  });
  BOTTOM_ROW.forEach((letter, index) => {
    table[`Key${letter.toUpperCase()}`] = 44 + index;
  });
  for (let n = 1; n <= 10; n += 1) table[`F${n}`] = 58 + n;
  for (let n = 13; n <= 24; n += 1) table[`F${n}`] = 170 + n;
  return table;
}

const PHYSICAL_KEYS = buildTable();

/** The evdev number for a physical key code, or null when the code is not placed. */
export function linuxPhysicalKey(code: string | undefined): number | null {
  if (!code) return null;
  return Object.hasOwn(PHYSICAL_KEYS, code) ? (PHYSICAL_KEYS[code] ?? null) : null;
}
