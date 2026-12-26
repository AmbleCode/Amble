/**
 * What a held action says in plain rows: the command it runs, where it goes, what it is called and
 * the words it writes, read from the names of its arguments so it holds for an app nobody has seen.
 * Adapted from OpenBot's `actionSummary` and `commandOf` (shared/tool-name.ts and
 * app/src/components/approvals/action-details.tsx, CopilotKit, MIT; see
 * legal/third-party-notices.txt), changed for Amble: the rows only sit above the exact arguments,
 * which the card always shows whole, so nothing here is the sole place a value appears.
 */
export interface ActionDetailLine {
  label: string;
  value: string;
}

export interface ActionDetails {
  command: string | null;
  lines: ActionDetailLine[];
  message: string | null;
}

/** Argument words that name where an action goes: a person, a channel, a page, a folder. */
const WHERE_WORDS = new Set(
  (
    "to cc bcc recipient recipients attendee attendees invitee invitees guest guests channel " +
    "conversation chat thread user users email emails parent folder calendar spreadsheet sheet " +
    "document doc database page repo repository project board list team workspace destination path"
  ).split(" "),
);
/** Argument words that name what an action is about. */
const TITLE_WORDS = new Set(["subject", "title", "summary", "name"]);
/** Argument words that name what an action writes. */
const MESSAGE_WORDS = new Set("text message body content markdown html comment blocks".split(" "));

function words(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

function label(key: string): string {
  const text = words(key).join(" ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

/** A value a person can read in one row: plain text, a number, or a list of those. */
function readable(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string"))
    return value
      .map((entry) => entry.trim())
      .filter(Boolean)
      .join(", ");
  return "";
}

export function actionDetails(args: Record<string, unknown>): ActionDetails {
  const where: ActionDetailLine[] = [];
  const title: ActionDetailLine[] = [];
  const messages: string[] = [];
  let command: string | null = null;
  for (const [key, raw] of Object.entries(args)) {
    const value = readable(raw);
    if (!value) continue;
    const parts = words(key);
    if (key === "command" && typeof raw === "string") command = raw;
    // A message's timestamp says which message, not what it says.
    else if (parts.at(-1) === "ts" || parts.at(-1) === "timestamp") continue;
    else if (parts.some((word) => MESSAGE_WORDS.has(word))) messages.push(value);
    else if (parts.some((word) => WHERE_WORDS.has(word))) where.push({ label: label(key), value });
    else if (parts.some((word) => TITLE_WORDS.has(word))) title.push({ label: label(key), value });
  }
  return { command, lines: [...where, ...title], message: messages.join("\n\n") || null };
}
