import type { StreamItem, UserMessageItem } from "@/types/stream";
import { parseTaskModePrompt } from "@getpaseo/client/internal/task-mode";
import { rankPromptMatches } from "./ranking";
import { sortStarredPrompts, type PromptSearchScope, type StarredPrompt } from "./starred-store";

export const RECENT_PROMPTS_LIMIT = 100;

const SPOKEN_INPUT_PATTERN =
  /^\s*<spoken-input>([\s\S]*?)<\/spoken-input>(?:\s*<instruction>This message was spoken by the user\.[\s\S]*?<\/instruction>)?\s*$/;
const SYSTEM_ENVELOPE_PATTERN = /^\s*<paseo-system\b[\s\S]*<\/paseo-system>\s*$/;
const GUEST_ENVELOPE_PATTERN =
  /^You are an agent assisting multiple participants\b[\s\S]*<\/paseo-guest-message>\s*$/;
const MARKER_START = "\n\n<paseo-message ";
const MARKER_PATTERN = /^<paseo-message((?:\s+[a-z-]+="[^"<>]*")+)\/>$/;
const MARKER_ATTR_PATTERN = /([a-z-]+)="([^"<>]*)"/gu;

export interface RecentPrompt {
  id: string;
  /** The original user request, excluding any recognized Amble task-mode guidance. */
  text: string;
  /** Whitespace-normalized text for display; rows clamp it to two lines. */
  excerpt: string;
  createdAt?: number;
  agentId?: string;
  workspaceId?: string;
  projectId?: string;
  starredId?: string | null;
  title?: string | null;
  section?: "starred" | "recent";
}

function unescapeXml(value: string): string {
  return value.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => {
    switch (entity) {
      case "&amp;":
        return "&";
      case "&lt;":
        return "<";
      case "&gt;":
        return ">";
      case "&quot;":
        return '"';
      case "&apos;":
        return "'";
      default:
        return entity;
    }
  });
}

/**
 * Extracts only person-authored segments from `<paseo-message .../>` envelopes when present.
 * Returns `null` if the string does not carry valid marker framing.
 */
function parseMarkedPersonTexts(raw: string): string[] | null {
  let cursor = raw.length;
  const collected: string[] = [];
  let sawAnyMarker = false;

  while (cursor > 0) {
    const start = raw.lastIndexOf(MARKER_START, cursor);
    if (start === -1) break;
    const tagStart = start + 2;
    const tagEnd = raw.indexOf("\n", tagStart);
    const markerSlice = tagEnd === -1 ? raw.slice(tagStart, cursor) : raw.slice(tagStart, tagEnd);
    const tagMatch = MARKER_PATTERN.exec(markerSlice.trimEnd());
    if (!tagMatch) break;

    const attrs: Record<string, string> = {};
    for (const [, name, val] of tagMatch[1]!.matchAll(MARKER_ATTR_PATTERN)) {
      if (name) attrs[name] = unescapeXml(val ?? "");
    }
    const len = Number(attrs.length);
    if (!Number.isInteger(len) || len < 0 || start < len) break;

    sawAnyMarker = true;
    const bodyStart = start - len;
    const body = raw.slice(bodyStart, start);
    const sourceRaw = attrs.source;
    const isPerson = sourceRaw === undefined || sourceRaw === "null";
    if (isPerson) {
      collected.unshift(body);
    }
    if (bodyStart === 0) break;
    cursor = bodyStart;
    if (raw[cursor - 1] === "\n") cursor -= 1;
  }

  return sawAnyMarker ? collected : null;
}

function messageIdentity(item: UserMessageItem): string {
  // A locally submitted message and its canonical twin share a clientMessageId
  // even though the daemon assigns a different server messageId, so the client
  // id has to win for the pair to collapse.
  return item.clientMessageId ?? item.messageId ?? item.id;
}

export function toPromptExcerpt(text: string): string {
  return text.replace(/\s+/gu, " ").trim();
}

/**
 * Unwraps recognized user envelopes (`<spoken-input>`, task-mode guidance) and returns null for
 * daemon/system/guest/agent-sent prompts.
 */
export function extractPersonPromptText(rawText: string): string[] {
  const marked = parseMarkedPersonTexts(rawText);
  const candidates = marked ?? [rawText];
  const results: string[] = [];
  for (const candidate of candidates) {
    if (SYSTEM_ENVELOPE_PATTERN.test(candidate)) continue;
    if (GUEST_ENVELOPE_PATTERN.test(candidate)) continue;
    const spoken = SPOKEN_INPUT_PATTERN.exec(candidate);
    const unwrapped = spoken ? spoken[1].trim() : candidate;
    const { text } = parseTaskModePrompt(unwrapped);
    if (text.trim().length === 0) continue;
    results.push(text);
  }
  return results;
}

/**
 * Newest-first over the already-loaded timeline order, returning only the person's own messages.
 */
export function collectRecentPrompts(
  items: readonly StreamItem[],
  limit: number = RECENT_PROMPTS_LIMIT,
  context?: { agentId?: string; workspaceId?: string; projectId?: string },
): RecentPrompt[] {
  const prompts: RecentPrompt[] = [];
  const seen = new Set<string>();
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item.kind !== "user_message") continue;
    // Projected agent-to-agent messages (and guest senders) carry `sender`; never offer them as
    // the person's own prompts.
    if (item.sender !== undefined) continue;
    const texts = extractPersonPromptText(item.text);
    if (texts.length === 0) continue;
    const baseId = messageIdentity(item);
    const createdAt = item.timestamp instanceof Date ? item.timestamp.getTime() : undefined;
    for (let part = texts.length - 1; part >= 0; part -= 1) {
      const text = texts[part]!;
      const id = texts.length > 1 ? `${baseId}:${part}` : baseId;
      if (seen.has(id)) continue;
      seen.add(id);
      prompts.push({
        id,
        text,
        excerpt: toPromptExcerpt(text),
        ...(context !== undefined && createdAt !== undefined ? { createdAt } : {}),
        ...(context?.agentId ? { agentId: context.agentId } : {}),
        ...(context?.workspaceId ? { workspaceId: context.workspaceId } : {}),
        ...(context?.projectId ? { projectId: context.projectId } : {}),
      });
      if (prompts.length >= limit) return prompts;
    }
  }
  return prompts;
}

export function appendPromptToDraft(draft: string, prompt: string): string {
  if (draft.length === 0) return prompt;
  return `${draft}\n\n${prompt}`;
}

export function isPromptSearchShortcut(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): boolean {
  return (
    event.ctrlKey === true &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "r"
  );
}

function inPromptScope(
  prompt: RecentPrompt,
  scope: PromptSearchScope,
  target: { agentId?: string; workspaceId?: string; projectId?: string },
): boolean {
  if (scope === "thread") {
    return prompt.agentId === undefined || prompt.agentId === target.agentId;
  }
  if (scope === "project") {
    if (target.workspaceId && prompt.workspaceId === target.workspaceId) return true;
    if (target.projectId && prompt.projectId === target.projectId) return true;
    return false;
  }
  return true;
}

export function buildPromptSearchItems(input: {
  query: string;
  scope: PromptSearchScope;
  agentId?: string;
  workspaceId?: string;
  projectId?: string;
  starred: readonly StarredPrompt[];
  localPrompts: readonly RecentPrompt[];
  remotePrompts: readonly RecentPrompt[];
  now?: number;
}): RecentPrompt[] {
  const now = input.now ?? Date.now();
  const normalizedQuery = input.query.trim().toLowerCase();

  const sortedStarred = sortStarredPrompts(input.starred);
  const starredItems: RecentPrompt[] = sortedStarred.map((star) => ({
    id: star.id,
    text: star.text,
    excerpt: toPromptExcerpt(star.text),
    createdAt: star.lastUsedAt ?? star.createdAt,
    starredId: star.id,
    title: star.title,
    section: "starred",
  }));

  const starredByText = new Map(sortedStarred.map((star) => [star.text, star] as const));

  // Merge local + remote history in newest-first order, skipping items whose text is already
  // shown as a pinned starred item so it is not duplicated immediately below.
  const mergedRecent: RecentPrompt[] = [];
  const seenIds = new Set<string>();
  const seenTexts = new Set<string>();

  const combinedHistory = [...input.localPrompts, ...input.remotePrompts].sort(
    (left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0),
  );

  for (const entry of combinedHistory) {
    if (seenIds.has(entry.id) || seenTexts.has(entry.text)) continue;
    if (!inPromptScope(entry, input.scope, input)) continue;
    const star = starredByText.get(entry.text);
    if (star) continue;
    seenIds.add(entry.id);
    seenTexts.add(entry.text);
    mergedRecent.push({
      ...entry,
      starredId: null,
      title: null,
      section: "recent",
    });
  }

  if (normalizedQuery.length === 0) {
    return [...starredItems, ...mergedRecent];
  }

  const rankedStarred = rankPromptMatches(
    input.query,
    starredItems.map((item) => ({
      item,
      text: item.title ? `${item.title}\n${item.text}` : item.text,
      time: item.createdAt ?? 0,
      exactTitleMatch: item.title?.toLowerCase() === normalizedQuery,
    })),
    now,
  );

  const rankedRecent = rankPromptMatches(
    input.query,
    mergedRecent.map((item) => ({
      item,
      text: item.text,
      time: item.createdAt ?? 0,
    })),
    now,
  );

  return [...rankedStarred, ...rankedRecent];
}
