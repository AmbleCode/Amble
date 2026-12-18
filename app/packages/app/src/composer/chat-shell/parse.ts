/**
 * `!git status` is a command for the computer; anything else is a message. The command must start
 * right after a single `!`, so "! really" and "!!" are still ordinary messages.
 */
export function parseShellCommandText(text: string): string | null {
  const match = /^\s*!(?![\s!])([\s\S]+)$/u.exec(text);
  return match ? (match[1] ?? "").trim() : null;
}
