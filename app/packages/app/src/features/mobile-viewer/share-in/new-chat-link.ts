/**
 * `amble://new?text=…` (also `amble://`, and the `-foundation` schemes): another app, a Shortcut,
 * a web page, a QR code or an NFC tag opens Amble on a new chat with text ready. Includes MIT-licensed
 * work, Copyright (c) 2026 kaishi00.
 *
 * Any of those can open a link, and an agent acts on what it reads, so a link never sends: its
 * text becomes an unsent draft in the project the person picks, and they send it themselves.
 * `send=1`, `profile` and `title` are not read: Amble has no profile per link, the
 * person picks the project and computer, and a chat is named the usual way.
 */

/** Longest text a link may carry. Longer links are refused whole rather than cut short. */
export const NEW_CHAT_LINK_MAX_TEXT = 8000;

export type NewChatLinkRequest = { kind: "text"; text: string } | { kind: "tooLong" };

const NEW_CHAT_LINK = /^(?:amble|amble)(?:-foundation)?:\/\/new\/?(?:\?([^#]*))?(?:#.*)?$/i;

/** True for a new chat link. It is not a route: the share-in host reads it instead. */
export function isNewChatLinkUrl(url: string): boolean {
  return NEW_CHAT_LINK.test(url);
}

/** Removes control characters other than tab and newline, and normalizes line endings. */
function cleanText(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
}

/**
 * Reads a new chat link. Null for anything else, a malformed query or a link with no text
 * (a bare `amble://new` opens Amble as it is; it does not pick a project for the person).
 */
export function parseNewChatLink(url: string): NewChatLinkRequest | null {
  const match = NEW_CHAT_LINK.exec(url);
  if (!match) return null;
  let text: string | undefined;
  for (const pair of (match[1] ?? "").split("&")) {
    if (!pair) continue;
    const split = pair.indexOf("=");
    const key = split < 0 ? pair : pair.slice(0, split);
    if (key !== "text" || text !== undefined) continue;
    try {
      text = decodeURIComponent(pair.slice(split + 1).replace(/\+/g, " "));
    } catch {
      return null;
    }
  }
  const cleaned = cleanText(text ?? "");
  if (!cleaned.trim()) return null;
  if (cleaned.length > NEW_CHAT_LINK_MAX_TEXT) return { kind: "tooLong" };
  return { kind: "text", text: cleaned };
}
