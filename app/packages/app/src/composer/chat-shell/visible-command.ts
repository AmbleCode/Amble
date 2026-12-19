// Control, direction and zero-width characters. Ranges, not \p classes, so every engine reads them alike.
const UNSEEN =
  // Each code point is listed on its own account, combining ones included.
  // oxlint-disable-next-line no-control-regex, no-misleading-character-class
  /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFFB\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/gu;

/** The command as the card shows it: characters that would not be seen are spelled out. */
export function visibleCommand(command: string): string {
  return command
    .replaceAll("\r\n", "\n")
    .replace(
      UNSEEN,
      (character) => `⟨U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}⟩`,
    );
}
