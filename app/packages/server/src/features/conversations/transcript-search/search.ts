import type {
  TranscriptSearchPayload,
  TranscriptSearchRequest,
  TranscriptSearchResult,
} from "@getpaseo/protocol/transcript-search";
import type { IndexedMessage, IndexScope, MessageHit, TranscriptIndex } from "./index-store.js";
import {
  createTextMatcher,
  excerpt,
  PatternError,
  queryWords,
  wordExpression,
  wordRanges,
  type Range,
} from "./match.js";

/** A chat the caller is already authorized to read. */
export interface SearchableChat {
  agentId: string;
  title: string | null;
  provider: string;
  workspaceId: string | null;
  projectId: string | null;
  projectName: string | null;
  archivedAt: string | null;
  updatedAt: string;
}

export interface TranscriptRow {
  seq: number;
  timestamp: string;
  item: { type: string; text?: unknown };
}

/** The saved history. It starts no provider and reads no provider files. */
export interface TranscriptSource {
  describe(scope: {
    agentId: string;
    subagentId?: string;
  }): Promise<{ epoch: string; seq: number; retirementCount: number } | null>;
  listChildren(agentId: string): Promise<
    readonly {
      subagentId: string;
      retired: boolean;
      descriptor: { title?: string | null; description?: string | null } | null;
    }[]
  >;
  readRows(scope: { agentId: string; subagentId?: string }): Promise<readonly TranscriptRow[]>;
}

export interface TranscriptSearchInput {
  request: Omit<TranscriptSearchRequest, "type" | "requestId">;
  chats: readonly SearchableChat[];
  /** Every chat that still exists, authorized or not; others are dropped from the index. */
  existingAgentIds: ReadonlySet<string>;
  index: TranscriptIndex;
  source: TranscriptSource;
  isActive(): boolean;
  now?(): number;
  /** Time spent bringing the index up to date before answering with what it has. */
  indexBudgetMs?: number;
  scanBudgetMs?: number;
}

const MAX_MESSAGE_CHARS = 64 * 1024;
const MATCHES_PER_CHAT = 3;
const SCAN_PAGE = 400;
/** The longest one page of a pattern may hold the host. */
const PAGE_TIMEOUT_MS = 500;

interface Scope extends IndexScope {
  chat: SearchableChat;
  subagentName?: string;
}
interface Hit extends MessageHit {
  ranges: Range[];
}

export async function searchTranscripts(
  input: TranscriptSearchInput,
): Promise<Omit<TranscriptSearchPayload, "requestId">> {
  const { request } = input;
  const filter = request.filter ?? {};
  const chats = input.chats.filter(
    (chat) =>
      (!filter.projectId || chat.projectId === filter.projectId) &&
      (!filter.provider || chat.provider === filter.provider) &&
      (filter.status !== "open" || !chat.archivedAt) &&
      (filter.status !== "archived" || Boolean(chat.archivedAt)),
  );
  const projects = new Map<string, string>();
  for (const chat of input.chats)
    if (chat.projectId) projects.set(chat.projectId, chat.projectName ?? chat.projectId);
  const facets = {
    projects: [...projects]
      .map(([projectId, name]) => ({ projectId, name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    providers: [...new Set(input.chats.map((chat) => chat.provider))].sort(),
  };

  input.index.retain(input.existingAgentIds);
  const synced = await syncIndex(input, chats, filter.includeSubagents !== false);
  const coverage = {
    chats: chats.length,
    searched: synced.searched,
    pending: synced.pending,
    withoutMessages: synced.withoutMessages,
    truncated: false,
  };
  const empty = { results: [], coverage, ...facets };
  if (!request.query.trim() || !input.isActive()) return { ...empty, error: null };

  const time = {
    since: parseTime(filter.since, 0),
    until: parseTime(filter.until, Number.MAX_SAFE_INTEGER),
  };
  let found: { hits: Hit[]; truncated: boolean };
  try {
    found =
      request.mode === "words"
        ? findWords(input.index, request.query, synced.scopes, time)
        : await scanText(input, synced.scopes, time);
  } catch (error) {
    if (error instanceof PatternError) return { ...empty, error: error.code };
    throw error;
  }
  const grouped = groupHits(found.hits, synced.scopes);
  const recent = (a: Group, b: Group) => b.latest - a.latest;
  grouped.sort(request.sort === "recent" ? recent : (a, b) => b.score - a.score || recent(a, b));
  const limit = request.limit ?? 50;
  const results = grouped.slice(0, limit).map((group) => toResult(input.index, group));
  coverage.truncated = found.truncated || grouped.length > limit;
  return { results, coverage, ...facets, error: null };
}

async function syncIndex(
  input: TranscriptSearchInput,
  chats: readonly SearchableChat[],
  includeSubagents: boolean,
) {
  const now = input.now ?? Date.now;
  const deadline = now() + (input.indexBudgetMs ?? 4_000);
  const scopes: Scope[] = [];
  let searched = 0;
  let pending = 0;
  let withoutMessages = 0;
  // Newest first, so a first search of a long history covers what was used last.
  const ordered = [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  /** True when the scope can be searched, false when it has to wait, null when nothing is saved. */
  async function sync(scope: Scope): Promise<boolean | null> {
    const address = {
      agentId: scope.agentId,
      ...(scope.subagentId ? { subagentId: scope.subagentId } : {}),
    };
    const head = await input.source.describe(address);
    if (!head) return null;
    const signature = `${head.epoch}:${head.seq}:${head.retirementCount}`;
    const indexed = input.index.signature(scope);
    if (indexed !== signature) {
      // An out-of-date copy may hold rewound text, so it is not searched until replaced.
      if (now() >= deadline || !input.isActive()) return false;
      const rows = await input.source.readRows(address);
      input.index.replace(scope, signature, toMessages(rows));
      // Reading the rows yields to other requests; give them a turn between chats too.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    scopes.push(scope);
    return true;
  }

  for (const chat of ordered) {
    const own = await sync({ chat, agentId: chat.agentId, subagentId: "" });
    let waiting = own === false;
    let saved = own !== null;
    if (includeSubagents) {
      for (const child of await input.source.listChildren(chat.agentId)) {
        if (child.retired || !child.descriptor) continue;
        const name = child.descriptor.title ?? child.descriptor.description;
        const state = await sync({
          chat,
          agentId: chat.agentId,
          subagentId: child.subagentId,
          ...(name ? { subagentName: name } : {}),
        });
        if (state === false) waiting = true;
        if (state !== null) saved = true;
      }
    }
    if (waiting) pending++;
    else if (saved) searched++;
    else withoutMessages++;
  }
  return { scopes, searched, pending, withoutMessages };
}

function toMessages(rows: readonly TranscriptRow[]): IndexedMessage[] {
  const messages: IndexedMessage[] = [];
  for (const row of rows) {
    const { type, text } = row.item;
    if (type !== "user_message" && type !== "assistant_message") continue;
    if (typeof text !== "string" || !text) continue;
    messages.push({
      seq: row.seq,
      role: type === "user_message" ? "user" : "assistant",
      time: parseTime(row.timestamp, 0),
      text: text.slice(0, MAX_MESSAGE_CHARS),
    });
  }
  return messages;
}

/** A chat matches when every word is in it somewhere, not necessarily in one message. */
function findWords(
  index: TranscriptIndex,
  query: string,
  scopes: readonly Scope[],
  time: { since: number; until: number },
): { hits: Hit[]; truncated: boolean } {
  const words = queryWords(query);
  if (!words.length) return { hits: [], truncated: false };
  let selected: readonly IndexScope[] = scopes;
  let truncated = false;
  for (const word of words) {
    const matched = index.match(wordExpression(word), selected, time);
    truncated ||= matched.length >= 5000;
    const keys = new Set(matched.map(scopeKey));
    selected = selected.filter((scope) => keys.has(scopeKey(scope)));
    if (!selected.length) return { hits: [], truncated };
  }
  const any = index.match(words.map(wordExpression).join(" OR "), selected, time);
  return {
    hits: any.map(withRanges(words)),
    truncated: truncated || any.length >= 5000,
  };
}

async function scanText(
  input: TranscriptSearchInput,
  scopes: readonly Scope[],
  time: { since: number; until: number },
): Promise<{ hits: Hit[]; truncated: boolean }> {
  const { request } = input;
  const regex = request.mode === "regex";
  const match = createTextMatcher({
    query: request.query,
    regex,
    matchCase: regex ? request.matchCase === true : true,
  });
  const now = input.now ?? Date.now;
  const deadline = now() + (input.scanBudgetMs ?? 2_000);
  const hits: Hit[] = [];
  for (let offset = 0; ; offset += SCAN_PAGE) {
    const remaining = deadline - now();
    if (remaining <= 0 || hits.length >= 5000) return { hits, truncated: true };
    const page = input.index.page(scopes, time, offset, SCAN_PAGE);
    const ranges = match(
      page.map((message) => message.text),
      Math.min(remaining, PAGE_TIMEOUT_MS),
    );
    page.forEach((message, position) => {
      const found = ranges[position];
      if (found?.length) hits.push(Object.assign(message, { ranges: found }));
    });
    if (page.length < SCAN_PAGE) return { hits, truncated: false };
    // Other requests get a turn between pages.
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (!input.isActive()) return { hits: [], truncated: true };
  }
}

interface Group {
  scope: Scope;
  hits: Hit[];
  latest: number;
  score: number;
}

function groupHits(hits: readonly Hit[], scopes: readonly Scope[]): Group[] {
  const byKey = new Map(scopes.map((scope) => [scopeKey(scope), scope]));
  const groups = new Map<string, Group>();
  for (const hit of hits) {
    const key = scopeKey(hit);
    const scope = byKey.get(key);
    if (!scope) continue;
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { scope, hits: [], latest: 0, score: 0 }));
    group.hits.push(hit);
    group.latest = Math.max(group.latest, hit.time);
    // bm25 is negative and lower is better; a scan has no rank, so its matches are counted.
    group.score += hit.rank ? -hit.rank : hit.ranges.length;
  }
  return [...groups.values()];
}

function toResult(index: TranscriptIndex, group: Group): TranscriptSearchResult {
  const { scope, hits } = group;
  // The messages holding the most matches, shown in the order they were written.
  const best = [...hits]
    .sort((a, b) => b.ranges.length - a.ranges.length || a.rank - b.rank || b.time - a.time)
    .slice(0, MATCHES_PER_CHAT)
    .sort((a, b) => a.seq - b.seq);
  const { agentId: _agentId, ...chat } = scope.chat;
  return {
    agentId: scope.agentId,
    ...(scope.subagentId ? { subagentId: scope.subagentId } : {}),
    ...(scope.subagentName ? { subagentName: scope.subagentName } : {}),
    ...chat,
    matchCount: hits.length,
    matches: best.map((hit) => toMatch(index, hit)),
  };
}

function toMatch(index: TranscriptIndex, hit: Hit): TranscriptSearchResult["matches"][number] {
  const { before, after } = index.neighbors(hit);
  const match: TranscriptSearchResult["matches"][number] = {
    seq: hit.seq,
    role: hit.role,
    timestamp: new Date(hit.time).toISOString(),
    ...excerpt(hit.text, hit.ranges),
  };
  if (before) match.before = excerpt(before, []).snippet;
  if (after) match.after = excerpt(after, []).snippet;
  return match;
}

function withRanges(words: readonly string[]) {
  return (hit: MessageHit): Hit => Object.assign(hit, { ranges: wordRanges(hit.text, words) });
}

function scopeKey(scope: IndexScope): string {
  return `${scope.agentId}\n${scope.subagentId}`;
}

function parseTime(value: string | undefined, fallback: number): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? fallback : parsed;
}
