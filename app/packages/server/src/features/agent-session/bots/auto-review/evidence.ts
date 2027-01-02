import type {
  AgentTimelineItem,
  ToolCallTimelineItem,
} from "../../../../server/agent/agent-sdk-types.js";
import { mergeToolCallItems } from "../../../../server/agent/timeline-projection.js";
import { boundReviewText } from "./request.js";

const MAX_SOURCE = 4000;
const MAX_SOURCES = 24_000;

/** What the Bot read, as the checker gets it. `cut` says something was left out. */
export interface MessageSources {
  text: string;
  cut: boolean;
}

export interface TimelineEvidenceRow {
  timestamp: string;
  item: AgentTimelineItem;
  /** A prompt the provider never accepted; the Bot did not see it. */
  rejected?: boolean;
}

/**
 * The Bot's own words about the message are not evidence for it. Providers spell a tool's name in
 * different places, and `heartbeat` is a scheduled prompt shown as a tool call.
 */
const NOT_EVIDENCE = /send_nudge|send a prepared nudge|proactivity_settings|^heartbeat$/i;

function isOwnWords(item: ToolCallTimelineItem): boolean {
  const { detail } = item;
  // A tool loaded on demand arrives as `amble_call`, with the real name in its input.
  const called =
    detail.type === "unknown" ? (detail.input as { name?: unknown } | null)?.name : undefined;
  return [item.name, item.mcp?.tool, item.metadata?.["title"], called].some(
    (name) => typeof name === "string" && NOT_EVIDENCE.test(name),
  );
}

interface Read {
  /** What came back, with a short note of what was asked. Null when nothing readable did. */
  record: Record<string, unknown> | null;
  /** The record is less than the Bot got. */
  partial: boolean;
}

const NOTHING: Read = { record: null, partial: false };

function given(value: unknown): boolean {
  if (value === undefined || value === null || value === "") return false;
  return !Array.isArray(value) || value.length > 0;
}

/** `asked` labels the result; it is not a result by itself. */
function read(asked: object, result: Record<string, unknown>, partial = false): Read {
  if (!Object.values(result).some(given)) return { record: null, partial: true };
  return { record: { ...asked, ...result }, partial };
}

/**
 * Only what a call returned. What the Bot typed into it (file text, edits, a plan, a sub-agent's
 * task, tool arguments) is its own writing and would let a claim vouch for itself.
 */
function readDetail(detail: ToolCallTimelineItem["detail"]): Read {
  switch (detail.type) {
    case "shell":
      return read(
        { command: detail.command },
        { output: detail.output, exitCode: detail.exitCode },
      );
    case "read":
      return read({ filePath: detail.filePath }, { content: detail.content });
    case "search":
      return read(
        { query: detail.query },
        {
          content: detail.content,
          filePaths: detail.filePaths,
          webResults: detail.webResults,
          annotations: detail.annotations,
          numFiles: detail.numFiles,
          numMatches: detail.numMatches,
        },
        detail.truncated === true,
      );
    case "fetch":
      return read({ url: detail.url }, { result: detail.result, code: detail.code });
    case "worktree_setup":
      return read({}, { log: detail.log }, detail.truncated === true);
    // A digest of what the sub-agent did, never everything it found.
    case "sub_agent":
      return { ...read({}, { log: detail.log, actions: detail.actions }), partial: true };
    case "plain_text":
      return read({ label: detail.label }, { text: detail.text });
    case "unknown":
      return read({}, { output: detail.output });
    default:
      return NOTHING;
  }
}

/** Serialized, masked and bounded. `cut` is set when any of that lost something. */
function bound(record: Record<string, unknown>): { text: string; cut: boolean } {
  let cut = false;
  const full = JSON.stringify(record, (_key, value: unknown) => {
    // The checker reads text only, and image bytes would use up the whole allowance.
    const image =
      (typeof value === "string" && value.startsWith("data:")) ||
      (value as { type?: unknown } | null)?.type === "image";
    if (!image) return value;
    cut = true;
    return "[image]";
  });
  const bounded = boundReviewText(full, MAX_SOURCE);
  // The timeline may have cut the item already, and masking can take ordinary facts with it.
  if (
    full.length > MAX_SOURCE ||
    full.includes("…[truncated") ||
    bounded.split("[redacted").length > full.split("[redacted").length
  )
    cut = true;
  // Read text must not be able to close the <sources> block it is quoted in.
  return { text: bounded.replaceAll("<", "\\u003c"), cut };
}

/**
 * The tool calls since the last message the Bot was given, one per call, newest first. A call is
 * recorded when it starts and again as it finishes, and a later row may not repeat everything.
 */
function callsSincePrompt(rows: readonly TimelineEvidenceRow[], until: number) {
  const window: ToolCallTimelineItem[] = [];
  let prompt: string | null = null;
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const { item, timestamp, rejected } = rows[index]!;
    if (Date.parse(timestamp) > until || rejected) continue;
    if (item.type === "user_message") {
      prompt = item.text;
      break;
    }
    if (item.type === "tool_call") window.push(item);
  }
  const calls = new Map<string, ToolCallTimelineItem>();
  for (const item of window.toReversed()) {
    const earlier = calls.get(item.callId);
    calls.delete(item.callId);
    calls.set(item.callId, earlier ? mergeToolCallItems(earlier, item) : item);
  }
  return { calls: [...calls.values()].toReversed(), prompt };
}

/** One call as the checker gets it, and whether anything of it was left out. */
function sourceOf(item: ToolCallTimelineItem): { text: string | null; cut: boolean } {
  const { record, partial } = readDetail(item.detail);
  const failed = item.status === "failed";
  // A call still running has not returned anything to miss.
  const missed = partial && item.status !== "running";
  if (!record && !failed) return { text: null, cut: missed };
  const part = bound({
    tool: item.name,
    ...(failed ? { failed: true, error: item.error } : {}),
    ...record,
  });
  return { text: part.text, cut: missed || part.cut };
}

/**
 * What the Bot read for a message: the tool results up to `until`, back to the last message it was
 * given, and that message. Bounded; `cut` says something was left out. Null when no tool result can
 * be read, so the message is not reported as checked.
 */
export function evidenceFrom(
  rows: readonly TimelineEvidenceRow[],
  until: number,
): MessageSources | null {
  const { calls, prompt } = callsSincePrompt(rows, until);
  // A fact the person stated is in no tool result, so their message keeps its place.
  const asked = prompt ? bound({ messageToTheAgent: prompt }) : null;
  const parts: string[] = [];
  let size = asked?.text.length ?? 0;
  let cut = asked?.cut ?? false;
  for (const item of calls) {
    if (isOwnWords(item)) continue;
    const source = sourceOf(item);
    cut ||= source.cut;
    if (source.text === null) continue;
    if (size + source.text.length > MAX_SOURCES) {
      cut = true;
      break;
    }
    size += source.text.length;
    parts.push(source.text);
  }
  if (!parts.length) return null;
  if (asked) parts.push(asked.text);
  return { text: parts.join("\n"), cut };
}
