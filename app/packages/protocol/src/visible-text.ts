// Hosts and saved chats carry some messages as "CODE: text". The code stays on the wire and in
// storage, where it is matched; this removes it from what a person reads.

// A code counts only where a message starts: the start of a line, or after a wrapping "Error: " or
// "[System Error] ". A setting name in the middle of a sentence is left alone.
const CODE_PREFIX = /(^|\n|:[ \t]+|\][ \t]+)(?:AMBLE|AMBLE)_[A-Z0-9_]+:[ \t]*/g;
const BARE_CODE = /^(?:AMBLE|AMBLE)_[A-Z0-9_]+$/;

const NO_MESSAGE_TEXT = "Something went wrong. Try again.";

export function hideProductCodes(text: string): string {
  if (BARE_CODE.test(text)) return NO_MESSAGE_TEXT;
  let current = text;
  for (;;) {
    const next = current.replace(CODE_PREFIX, "$1");
    if (next === current) return current;
    current = next;
  }
}

export function isProductCode(code: string): boolean {
  return BARE_CODE.test(code);
}
