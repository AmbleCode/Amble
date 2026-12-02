import { encodeTerminalKeyInput } from "@getpaseo/protocol/terminal-key-input";
import { TerminalInputModeTracker } from "@getpaseo/protocol/terminal-input-mode";

export function resolveTerminalKeyToken(key: string, literal: boolean, preamble = ""): string {
  if (literal) {
    return key;
  }

  const match = /^((?:[CMS]-)*)(.+)$/.exec(key);
  if (!match) {
    return key;
  }
  const [, modifiers, token] = match;
  const aliases: Record<string, string> = {
    Up: "ArrowUp",
    Down: "ArrowDown",
    Left: "ArrowLeft",
    Right: "ArrowRight",
    BSpace: "Backspace",
    Space: " ",
  };
  const inputMode = new TerminalInputModeTracker();
  inputMode.feed(preamble);
  const encodedKey = Object.hasOwn(aliases, token) ? aliases[token] : token;
  return (
    encodeTerminalKeyInput(
      {
        key: encodedKey,
        ctrl: modifiers.includes("C-"),
        alt: modifiers.includes("M-"),
        shift: modifiers.includes("S-"),
      },
      { inputMode: inputMode.getState() },
    ) || key
  );
}
