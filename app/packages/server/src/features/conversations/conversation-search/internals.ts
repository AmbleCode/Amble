// Contains work by Silent Hacks, Apache-2.0.
// Modified by Amble 2026-10-16:
// bounded direct matching through the authorized history cache; no provider readers.
import { tokenizeQuery } from "@getpaseo/protocol/search/text-match";
import {
  readCachedAgentHistoryPage,
  resolveAgentHistoryCacheIdentity,
  type AgentHistoryCache,
  type AgentHistoryCacheRecord,
} from "../../agent-tools/agent-history-cache/index.js";
import {
  prepareAgentHistoryQuery,
  type AgentHistorySearchScope,
  type AgentHistorySearchCandidate,
} from "../../../server/agent-history-search.js";

export interface ConversationContentMatch {
  source: "user" | "assistant";
  snippet: string;
  cachedAt: string;
  /** Canonical message timestamp and sequence in this exact authorized cache snapshot. */
  timestamp?: string;
  seq?: number;
}

/** A disposable tail can never establish complete persisted-history coverage. */
export interface ConversationSearchCoverage {
  status: "partial" | "unavailable";
  truncated: boolean;
}

type RecordWithVisibility = AgentHistoryCacheRecord & { internal?: boolean };
export interface ConversationSearchOptions<R extends RecordWithVisibility> {
  query: string;
  /** What a title match may look at; one workspace's list searches titles only. */
  scope?: AgentHistorySearchScope;
  cache?: Pick<AgentHistoryCache, "read" | "capture">;
  readRecord(agentId: string): Promise<R | null>;
  resolveProjectId(workspaceId: string | null): Promise<string | null>;
  /** Re-read the live principal, agent and project grant; never a captured allow-list. */
  authorize(agentId: string): Promise<boolean>;
  isActive(): boolean;
  signal?: AbortSignal;
  /** Tests/embedders can lower, but cannot raise, the content-work limits. */
  limits?: Partial<typeof CONTENT_LIMITS>;
  now?: () => number;
}

const CONTENT_LIMITS = {
  cacheReads: 16,
  rows: 2_000,
  textBytes: 2 * 1024 * 1024,
  durationMs: 1_500,
  requestDurationMs: 3_000,
};
const MAX_QUERY_CHARS = 256;
const MAX_QUERY_TOKENS = 16;
const MAX_SNIPPET_CHARS = 180;

function snippet(text: string, token: string): string {
  // Lowercase expansion can shift offsets (for example dotted capital I). Use a
  // bounded context and never return more than the wire excerpt bound.
  const lower = text.toLowerCase();
  let at = lower.indexOf(token);
  if (lower.length !== text.length) {
    let original = 0;
    let normalized = 0;
    for (const character of text) {
      if (normalized >= at) break;
      original += character.length;
      normalized += character.toLowerCase().length;
    }
    at = original;
  }
  const start = Math.max(0, at - 45);
  const end = Math.min(text.length, start + MAX_SNIPPET_CHARS - 2);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

/**
 * Metadata uses its existing fuzzy matcher. Only user/assistant text is searched,
 * with direct token matching, in bounded disposable snapshots. This owns no index,
 * provider lifecycle, filesystem path, timer beyond an awaited read, or permission.
 * The Session must still fence the final wire delivery against live authorization.
 */
export function createConversationSearch<R extends RecordWithVisibility>(
  input: ConversationSearchOptions<R>,
) {
  const limits = { ...CONTENT_LIMITS };
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const value = input.limits?.[key];
    if (value !== undefined && Number.isSafeInteger(value) && value >= 0)
      limits[key] = Math.min(limits[key], value);
  }
  const now = input.now ?? Date.now;
  const deadline = now() + limits.durationMs;
  const requestDeadline = now() + limits.requestDurationMs;
  const tokens = tokenizeQuery(input.query);
  const canSearchContent = Boolean(
    input.cache &&
    tokens.length &&
    input.query.length <= MAX_QUERY_CHARS &&
    tokens.length <= MAX_QUERY_TOKENS,
  );
  let truncated = Boolean(tokens.length && !canSearchContent && input.cache);
  let reads = 0;
  let rows = 0;
  let bytes = 0;
  let readable = false;
  const active = () => input.isActive() && !input.signal?.aborted;
  const abortIfNeeded = () => {
    if (!input.signal?.aborted) return;
    const error = new Error("Conversation search cancelled");
    error.name = "AbortError";
    throw error;
  };
  const expired = Symbol("conversation-search-expired");
  // Every injected await, including final authority/identity validation, shares
  // the overall deadline and cancellation signal. Content has a shorter budget
  // so existing metadata matches can still be authorized after it is exhausted.
  function waitFor<T>(
    operation: () => Promise<T>,
    until = requestDeadline,
  ): Promise<T | typeof expired> {
    abortIfNeeded();
    const remaining = Math.min(until, requestDeadline) - now();
    if (remaining <= 0) {
      truncated = true;
      return Promise.resolve(expired);
    }
    if (!active()) return Promise.resolve(expired);
    return new Promise((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout>;
      const cleanup = () => {
        clearTimeout(timer);
        input.signal?.removeEventListener("abort", abort);
      };
      const finish = (value: T | typeof expired) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      };
      const abort = () => {
        const error = new Error("Conversation search cancelled");
        error.name = "AbortError";
        fail(error);
      };
      timer = setTimeout(() => {
        truncated = true;
        finish(expired);
      }, remaining);
      input.signal?.addEventListener("abort", abort, { once: true });
      if (input.signal?.aborted) abort();
      // Install fences before invoking the injected callback, including a
      // callback that synchronously aborts or throws before returning a promise.
      void Promise.resolve()
        .then<T | typeof expired>(() => (settled || !active() ? expired : operation()))
        .then((value) => {
          if (settled) return undefined;
          if (now() >= Math.min(until, requestDeadline)) {
            truncated = true;
            finish(expired);
          } else finish(active() ? value : expired);
          return undefined;
        }, fail);
    });
  }
  const authorize = async (agentId: string, until = requestDeadline) => {
    const allowed = await waitFor(() => input.authorize(agentId), until);
    return allowed !== expired && allowed && active();
  };
  abortIfNeeded();
  const matches = new WeakMap<
    object,
    {
      valid?: () => boolean;
      validate?: () => Promise<boolean>;
      metadata: boolean;
    }
  >();
  async function match<C extends AgentHistorySearchCandidate>(
    candidate: C,
  ): Promise<(C & { contentMatch?: ConversationContentMatch }) | null> {
    abortIfNeeded();
    if (!active()) return null;
    const agentId = candidate.agent.id;
    const metadata = prepareAgentHistoryQuery(input.query, input.scope)(candidate);
    let contentMatch: ConversationContentMatch | undefined;
    let valid: (() => boolean) | undefined;
    let validate: (() => Promise<boolean>) | undefined;
    let contentMatches = false;
    if (
      canSearchContent &&
      reads < limits.cacheReads &&
      now() < deadline &&
      rows < limits.rows &&
      bytes < limits.textBytes
    ) {
      reads++;
      let admitted = true;
      let reading = true;
      let projectId: string | null = null;
      const current = () => admitted && active() && (!reading || now() < deadline);
      const authorized = async () => {
        if (!current()) return false;
        const allowed = await authorize(agentId, reading ? deadline : requestDeadline);
        admitted = allowed && current();
        return admitted;
      };
      // Guard every cache-owner await, especially the transcript read itself.
      const read = async () =>
        readCachedAgentHistoryPage({
          agentId,
          cache: {
            capture: (id) => input.cache!.capture(id),
            read: async (id, identity) => {
              if (!(await authorized())) return null;
              const result = await waitFor(() => input.cache!.read(id, identity), deadline);
              if (result === expired) {
                admitted = false;
                return null;
              }
              return (await authorized()) ? result : null;
            },
          },
          readRecord: async (id) => {
            if (!(await authorized())) return null;
            const result = await waitFor(
              () => input.readRecord(id),
              reading ? deadline : requestDeadline,
            );
            if (result === expired) {
              admitted = false;
              return null;
            }
            return (await authorized()) ? result : null;
          },
          resolveProjectId: async (id) => {
            if (!(await authorized())) return null;
            const result = await waitFor(
              () => input.resolveProjectId(id),
              reading ? deadline : requestDeadline,
            );
            if (result === expired) {
              admitted = false;
              return null;
            }
            if (!(await authorized())) return null;
            projectId = result;
            return result;
          },
          isActive: current,
        });
      try {
        const cached = await read();
        abortIfNeeded();
        if (cached && cached.isCurrent()) {
          reading = false;
          readable = true;
          const scanCachedRows = () => {
            const unmatched = new Set(
              tokens.filter((token) => !prepareAgentHistoryQuery(token, input.scope)(candidate)),
            );
            for (const row of cached.snapshot.rows) {
              if (
                !current() ||
                now() >= deadline ||
                rows >= limits.rows ||
                bytes >= limits.textBytes
              ) {
                truncated = true;
                break;
              }
              rows++;
              if (row.item.type !== "user_message" && row.item.type !== "assistant_message")
                continue;
              const text = row.item.text;
              const length = Buffer.byteLength(text, "utf8");
              if (bytes + length > limits.textBytes) {
                truncated = true;
                break;
              }
              bytes += length;
              const lower = text.toLowerCase();
              const found = tokens.filter((token) => lower.includes(token));
              for (const token of found) unmatched.delete(token);
              if (!contentMatch && found.length)
                contentMatch = {
                  source: row.item.type === "user_message" ? "user" : "assistant",
                  snippet: snippet(text, found[0]),
                  cachedAt: cached.cachedAt,
                  timestamp: row.timestamp,
                  seq: row.seq,
                };
            }
            return unmatched.size === 0;
          };
          contentMatches = scanCachedRows();
          valid = cached.isCurrent;
          const identity = JSON.stringify(
            resolveAgentHistoryCacheIdentity(cached.record, projectId),
          );
          validate = async () => {
            if (!cached.isCurrent() || !(await authorized())) return false;
            const latest = await waitFor(() => input.readRecord(agentId));
            if (latest === expired) return false;
            if (!latest || latest.internal || !(await authorized())) return false;
            const latestProjectId = await waitFor(() =>
              input.resolveProjectId(latest.workspaceId ?? null),
            );
            if (latestProjectId === expired) return false;
            return (
              (await authorized()) &&
              cached.isCurrent() &&
              JSON.stringify(resolveAgentHistoryCacheIdentity(latest, latestProjectId)) === identity
            );
          };
        }
      } catch {
        abortIfNeeded();
        // Cache errors are availability, never a successful complete search.
        // No arbitrary filesystem/provider error text crosses this boundary.
      }
    } else if (canSearchContent) truncated = true;
    if (!(metadata || contentMatches) || !active()) return null;
    if (!(await authorize(agentId)) || !active()) return null;
    const entry = { ...candidate, ...(contentMatches && contentMatch ? { contentMatch } : {}) };
    matches.set(entry, { valid, validate, metadata });
    return entry;
  }
  // A later candidate may await while a previously read agent is revoked/deleted.
  // Recheck every result after all reads; Session also fences outgoing delivery.
  async function filterCurrent<
    C extends AgentHistorySearchCandidate & { contentMatch?: ConversationContentMatch },
  >(candidates: readonly C[]): Promise<C[]> {
    const entries: C[] = [];
    for (const entry of candidates) {
      abortIfNeeded();
      if (!active()) break;
      if (!(await authorize(entry.agent.id)) || !active()) continue;
      const candidateMatch = matches.get(entry);
      if (
        candidateMatch &&
        ((candidateMatch.valid && !candidateMatch.valid()) ||
          (candidateMatch.validate && !(await candidateMatch.validate())))
      ) {
        if (candidateMatch.metadata && active() && (await authorize(entry.agent.id)) && active())
          entries.push({ ...entry, contentMatch: undefined });
      } else entries.push(entry);
    }
    return active() && now() < requestDeadline
      ? entries.flatMap((entry) => {
          const state = matches.get(entry);
          if (!state?.valid || state.valid()) return [entry];
          return state.metadata ? [{ ...entry, contentMatch: undefined }] : [];
        })
      : [];
  }
  return {
    match,
    filterCurrent,
    coverage: (): ConversationSearchCoverage => ({
      status: readable ? "partial" : "unavailable",
      truncated,
    }),
  };
}
