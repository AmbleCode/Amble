import { HANDOFF_TASK_MAX } from "../bot-escalation/handoff-policy.js";

/** Most hand-offs read from one reply. The rest are not sent and the Owner is told. */
export const REPLY_MENTIONS_MAX = 2;
/** Only the start of a reply is read for mentions, so one long reply costs a bounded scan. */
export const REPLY_SCAN_MAX = 20_000;

export interface MentionCandidate {
  botId: string;
  name: string;
}

export type ReplyMention =
  | { kind: "handoff"; botId: string; name: string; task: string }
  | { kind: "ambiguous"; name: string }
  | { kind: "too_long"; botId: string; name: string };

export interface ParsedReplyMentions {
  mentions: ReplyMention[];
  /** Mentions beyond the per-reply limit, or a second mention of a Bot already addressed. */
  dropped: number;
}

const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Mark = (from: number, to: number) => void;

/** Fenced and indented code and block quotes, line by line. */
function markBlocks(text: string, mark: Mark): void {
  let offset = 0;
  let fence: string | null = null;
  let previousBlank = true;
  for (const line of text.split("\n")) {
    const end = offset + line.length + 1;
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      mark(offset, end);
      if (marker && marker[1]!.startsWith(fence[0]!) && marker[1]!.length >= fence.length)
        fence = null;
    } else if (marker) {
      fence = marker[1]!;
      mark(offset, end);
    } else if (/^\s{0,3}>/.test(line) || (previousBlank && /^(?: {4}|\t)\S/.test(line))) {
      mark(offset, end);
    }
    previousBlank = line.trim() === "";
    offset = end;
  }
}

/** Inline code: a run of backticks closes with a run of the same length. Unclosed quotes the rest. */
function markInlineCode(text: string, mark: Mark): void {
  for (let i = 0; i < text.length; ) {
    if (text[i] !== "`") {
      i += 1;
      continue;
    }
    let run = 0;
    while (text[i + run] === "`") run += 1;
    const close = text.indexOf("`".repeat(run), i + run);
    if (close < 0) {
      mark(i, text.length);
      return;
    }
    mark(i, close + run);
    i = close + run;
  }
}

/** Double quotes on one line. An odd quote mark leaves the rest of the line excluded. */
function markQuotes(text: string, mark: Mark): void {
  let offset = 0;
  for (const line of text.split("\n")) {
    let open = -1;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (open < 0 && (ch === '"' || ch === "“")) open = i;
      else if (open >= 0 && (ch === '"' || ch === "”")) {
        mark(offset + open, offset + i + 1);
        open = -1;
      }
    }
    if (open >= 0) mark(offset + open, offset + line.length);
    offset += line.length + 1;
  }
}

/**
 * Marks the characters of `text` where an @Name must not start a hand-off: fenced and indented
 * code, inline code, `<pre>` and `<code>`, block quotes and text inside double quotes. A mention
 * the Bot only quotes or shows as an example therefore does nothing. Anything unclear is treated
 * as excluded, because a missed hand-off costs a retry and a wrong one starts work.
 */
export function excludedSpans(text: string): boolean[] {
  const excluded = Array.from({ length: text.length }, () => false);
  const mark: Mark = (from, to) => {
    for (let i = Math.max(0, from); i < Math.min(text.length, to); i += 1) excluded[i] = true;
  };
  markBlocks(text, mark);
  markInlineCode(text, mark);
  for (const pair of text.matchAll(/<(pre|code)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi))
    mark(pair.index!, pair.index! + pair[0].length);
  markQuotes(text, mark);
  return excluded;
}

interface Found {
  start: number;
  bodyStart: number;
  key: string;
}

/** Every `@name,` or `@name:` that starts outside excluded text, longest names first. */
function findMentions(text: string, excluded: boolean[], names: string[]): Found[] {
  const lower = text.toLowerCase();
  const found: Found[] = [];
  for (let at = lower.indexOf("@"); at >= 0; at = lower.indexOf("@", at + 1)) {
    if (excluded[at]) continue;
    if (at > 0 && /[\w@./\\-]/.test(text[at - 1]!)) continue;
    for (const key of names) {
      // Spaces inside a name may be any run of whitespace in the reply.
      const pattern = new RegExp(`^${key.split(" ").map(escapeRegExp).join("\\s+")}([,:])`, "i");
      const match = pattern.exec(text.slice(at + 1, at + 1 + key.length + 40));
      if (!match) continue;
      const end = at + 1 + match[0].length;
      if (excluded.slice(at, end).some(Boolean)) continue;
      found.push({ start: at, bodyStart: end, key });
      at = end - 1;
      break;
    }
  }
  return found;
}

/** The task runs to the next mention or a blank line that is not inside code. */
function taskOf(text: string, excluded: boolean[], mention: Found, nextStart: number): string {
  let stop = nextStart;
  for (const blank of text.slice(mention.bodyStart, nextStart).matchAll(/\n[ \t]*\n/g)) {
    if (!excluded[mention.bodyStart + blank.index! + 1]) {
      stop = mention.bodyStart + blank.index!;
      break;
    }
  }
  return text.slice(mention.bodyStart, stop).trim();
}

/**
 * Reads `@Name, task` hand-offs from a Bot's reply. The name must be a Bot of the room (the
 * candidates), written whole and followed by a comma or a colon; the task is the rest of the
 * paragraph, up to the next mention. Names are matched without regard to case or extra spaces.
 * The task is never cut: a task over the hand-off limit comes back as `too_long`.
 */
export function parseReplyMentions(
  reply: string,
  candidates: readonly MentionCandidate[],
): ParsedReplyMentions {
  const text = reply.slice(0, REPLY_SCAN_MAX);
  if (!text.includes("@") || candidates.length === 0) return { mentions: [], dropped: 0 };
  const excluded = excludedSpans(text);
  const byName = new Map<string, MentionCandidate[]>();
  for (const candidate of candidates) {
    const key = normalize(candidate.name);
    if (key) byName.set(key, [...(byName.get(key) ?? []), candidate]);
  }
  const names = [...byName.keys()].sort((a, b) => b.length - a.length);
  const found = findMentions(text, excluded, names);

  const mentions: ReplyMention[] = [];
  const addressed = new Set<string>();
  let dropped = 0;
  found.forEach((mention, index) => {
    const task = taskOf(text, excluded, mention, found[index + 1]?.start ?? text.length);
    const same = byName.get(mention.key)!;
    if (!task) return;
    if (
      mentions.length >= REPLY_MENTIONS_MAX ||
      (same.length === 1 && addressed.has(same[0]!.botId))
    ) {
      dropped += 1;
      return;
    }
    if (same.length > 1) {
      mentions.push({ kind: "ambiguous", name: same[0]!.name });
      return;
    }
    const target = same[0]!;
    addressed.add(target.botId);
    mentions.push(
      task.length > HANDOFF_TASK_MAX
        ? { kind: "too_long", botId: target.botId, name: target.name }
        : { kind: "handoff", botId: target.botId, name: target.name, task },
    );
  });
  return { mentions, dropped };
}
