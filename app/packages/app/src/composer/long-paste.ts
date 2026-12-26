// A long paste becomes a text attachment instead of filling the message box.
// Adapted from OpenBot's composer/pasted-text.ts (MIT, Copyright (c) CopilotKit).

/** The length at which a paste becomes an attachment. */
export const LONG_PASTE_CHARACTERS = 4_000;

const PASTED_TEXT_NAME = /^Pasted text(?: \d+)?\.txt$/;

export function isLongPaste(text: string): boolean {
  return text.length >= LONG_PASTE_CHARACTERS && text.trim().length > 0;
}

/** "Pasted text.txt", numbered after the ones already attached or uploading. */
export function nextPastedTextName(fileNames: readonly string[]): string {
  const taken = new Set(fileNames.filter((name) => PASTED_TEXT_NAME.test(name)));
  let name = "Pasted text.txt";
  for (let index = 2; taken.has(name); index += 1) name = `Pasted text ${index}.txt`;
  return name;
}

/**
 * The words behind each uploaded paste, so its pill can put them back in the box. Held for this
 * session only: a draft restored after a restart keeps the file but not this shortcut.
 */
const pastedTexts = new Map<string, string>();

export function rememberPastedText(attachmentId: string, text: string): void {
  pastedTexts.set(attachmentId, text);
}

export function pastedTextFor(attachmentId: string): string | undefined {
  return pastedTexts.get(attachmentId);
}
