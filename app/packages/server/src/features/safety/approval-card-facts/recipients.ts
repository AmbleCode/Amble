// The real recipient or target of a connector action. Based on Hermes Agent approval/tool_policy.py
// recipient scan (MIT, Copyright (c) 2025 Nous Research) at commits 9fcff9e4e and e86153950, and the
// connector approval cards of 66b91067d, changed for Amble's permission requests.
//
// A message tool often names its recipient as `"Bob" <bad@x.example>` or `ok@a.example, "Bob, Jr"
// <bad@x.example>`. The card shows the address that mail goes to, with the display name beside it, so
// a friendly name cannot stand in for a different address.
import type { ApprovalRecipient } from "@getpaseo/protocol/approval-facts";

const MAX_RECIPIENTS = 20;
/** Arguments that name who or where a call sends to. */
const RECIPIENT_FIELD =
  /^(to|cc|bcc|recipients?|send_?to|reply_?to|channel|channel_?id|chat_?id|target|targets|address|addresses|email|emails|phone)$/i;
// Maximal runs between address delimiters; one with an "@" is an address token. A bare
// character-class run never backtracks, so extraction stays linear on any length or nesting.
const ADDR_TOKEN = /[^\s<>,;:"()[\]]+/g;
const SEPARATORS = /[,;]/;

export interface RecipientScan {
  recipients: ApprovalRecipient[];
  /** More recipients were present than the card lists. */
  cut: boolean;
}

/** The text inside the last `<...>` of an item, when it holds an address. */
function displayNameOf(item: string, address: string): string | undefined {
  const at = item.indexOf(address);
  if (at <= 0) return undefined;
  const before = item
    .slice(0, at)
    .replace(/[<\s]+$/u, "")
    .replace(/^["'\s]+|["'\s]+$/gu, "");
  return before.length > 0 && before.length <= 200 ? before : undefined;
}

function fromString(field: string, text: string, out: ApprovalRecipient[]): void {
  if (out.length > MAX_RECIPIENTS) return;
  if (text.includes("@")) {
    // Every address token is pulled out of the whole text, so a separator inside a quoted display
    // name or a comment cannot split an address or hide one.
    const seen = new Set<string>();
    for (const match of text.matchAll(ADDR_TOKEN)) {
      const token = match[0];
      if (!token.includes("@") || seen.has(token.toLowerCase())) continue;
      seen.add(token.toLowerCase());
      const shownAs = displayNameOf(text, token);
      out.push({ field, value: token.slice(0, 320), ...(shownAs ? { shownAs } : {}) });
      if (out.length > MAX_RECIPIENTS) return;
    }
    return;
  }
  const parts = SEPARATORS.test(text) ? text.split(SEPARATORS) : [text];
  for (const part of parts) {
    const value = part.trim();
    if (value) out.push({ field, value: value.slice(0, 320) });
    if (out.length > MAX_RECIPIENTS) return;
  }
}

function collect(field: string, value: unknown, out: ApprovalRecipient[], depth: number): void {
  if (out.length > MAX_RECIPIENTS || depth > 4 || value === null || value === undefined) return;
  if (typeof value === "string") fromString(field, value, out);
  else if (typeof value === "number") out.push({ field, value: String(value) });
  else if (Array.isArray(value)) for (const item of value) collect(field, item, out, depth + 1);
  else if (typeof value === "object") {
    for (const item of Object.values(value)) collect(field, item, out, depth + 1);
  }
}

/** The recipients and targets a tool call's arguments name, or none. */
export function scanRecipients(input: Record<string, unknown> | undefined): RecipientScan {
  const found: ApprovalRecipient[] = [];
  for (const [field, value] of Object.entries(input ?? {})) {
    if (RECIPIENT_FIELD.test(field)) collect(field.toLowerCase(), value, found, 0);
  }
  return found.length > MAX_RECIPIENTS
    ? { recipients: found.slice(0, MAX_RECIPIENTS), cut: true }
    : { recipients: found, cut: false };
}

/** The recipient fields of an input, as one comparable value. Used to notice a changed target. */
export function recipientSignature(input: Record<string, unknown> | undefined): string {
  const picked: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(input ?? {})) {
    if (RECIPIENT_FIELD.test(field)) picked[field.toLowerCase()] = value;
  }
  return stableJson(picked);
}

function stableJson(value: unknown): string {
  const sorted = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sorted);
    if (input && typeof input === "object") {
      return Object.fromEntries(
        Object.entries(input as Record<string, unknown>)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, item]) => [key, sorted(item)]),
      );
    }
    return input;
  };
  return JSON.stringify(sorted(value)) ?? "null";
}
