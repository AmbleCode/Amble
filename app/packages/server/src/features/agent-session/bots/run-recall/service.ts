import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import { createConversationSearch } from "../../../conversations/conversation-search/index.js";
import type { ConversationSearchOptions } from "../../../conversations/conversation-search/index.js";
import type { AgentHistoryCacheRecord } from "../../../agent-tools/agent-history-cache/index.js";
import type { AgentHistorySearchCandidate } from "../../../../server/agent-history-search.js";
import {
  ChordsRunRecallError,
  ChordsRunRecallInputSchema,
  RUN_RECALL_MAX_EXCERPT_BYTES,
  RUN_RECALL_MAX_MATCHES,
  RUN_RECALL_NOTICE,
  RUN_RECALL_REQUEST_MS,
  type ChordsRunRecallMatch,
  type ChordsRunRecallResult,
} from "./contracts.js";

type HistoryRecord = AgentHistoryCacheRecord & { internal?: boolean };

export interface ChordsRunRecallDeps {
  /**
   * Live authority for this exact bot, read each time: it is a current, unarchived Chords bot
   * and its owner/project grant still holds. App-only and revoked callers answer false.
   */
  authorizeBot(botId: string): Promise<boolean>;
  /**
   * Chords runtime pause (`botRuntime.assertOwnerRunning`). Rejects with code `BOT_RUNTIME_PAUSED`
   * while paused; any other rejection also fails closed. Pause is a safety stop, so recall is
   * refused while it holds, and it is re-read with the authority checks.
   */
  assertRuntimeRunning(): Promise<void>;
  /** Title of the bot's own conversation, or null when it no longer exists. */
  describeBot(botId: string): Promise<{ title?: string | null } | null>;
  /** Existing history-cache owner inputs; no second index or store is created here. */
  history: Pick<
    ConversationSearchOptions<HistoryRecord>,
    "cache" | "readRecord" | "resolveProjectId"
  >;
  requestMs?: number;
}

export interface ChordsRunRecall {
  search(botId: string, input: unknown, signal?: AbortSignal): Promise<ChordsRunRecallResult>;
}

/**
 * Who may search their own conversation: a live Bot. A project Coordinator or a Bot made in the
 * app carries no Bots label and is known only from the host's own records (`isHostBot`).
 */
export function createRunRecallBotAuthority(deps: {
  readAgent(
    agentId: string,
  ): Promise<{ labels: Record<string, string>; archivedAt?: string | null } | null>;
  isHostBot(agentId: string): Promise<boolean>;
  authorize(agentId: string): Promise<boolean>;
}): ChordsRunRecallDeps["authorizeBot"] {
  return async (botId) => {
    const agent = await deps.readAgent(botId);
    if (!agent || agent.archivedAt) return false;
    if (!readBotAgentDescriptor(agent.labels) && !(await deps.isHostBot(botId))) return false;
    return deps.authorize(botId);
  };
}

/** Throws the paused or denied error when the Chords runtime is no longer running. */
async function assertStillRunning(deps: ChordsRunRecallDeps): Promise<void> {
  const cause = await deps.assertRuntimeRunning().then(
    () => null,
    (error: unknown) => error ?? new Error("BOT_RUNTIME_UNAVAILABLE"),
  );
  if (!cause) return;
  throw new ChordsRunRecallError(
    (cause as { code?: unknown }).code === "BOT_RUNTIME_PAUSED"
      ? "CHORDS_RECALL_PAUSED"
      : "CHORDS_RECALL_DENIED",
  );
}

function clampExcerpt(text: string): string {
  if (Buffer.byteLength(text, "utf8") <= RUN_RECALL_MAX_EXCERPT_BYTES) return text;
  let end = Math.min(text.length, RUN_RECALL_MAX_EXCERPT_BYTES);
  while (end > 0 && Buffer.byteLength(text.slice(0, end), "utf8") > RUN_RECALL_MAX_EXCERPT_BYTES)
    end -= 1;
  return `${text.slice(0, end)}…`;
}

/**
 * Searches only the calling bot's own conversation through the existing conversation-search
 * owner. The bot id comes from the host-bound caller. Authority is re-read after every await and
 * once more immediately before results are returned; any failure drops the excerpts.
 */
export function createChordsRunRecall(deps: ChordsRunRecallDeps): ChordsRunRecall {
  const requestMs = Math.min(deps.requestMs ?? RUN_RECALL_REQUEST_MS, RUN_RECALL_REQUEST_MS);
  return {
    async search(botId, rawInput, signal) {
      const parsed = ChordsRunRecallInputSchema.safeParse(rawInput);
      if (!parsed.success) throw new ChordsRunRecallError("CHORDS_RECALL_INVALID");
      const { query } = parsed.data;
      const budget = new AbortController();
      const timer = setTimeout(() => budget.abort(), requestMs);
      (timer as unknown as { unref?: () => void }).unref?.();
      const onAbort = () => budget.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      const cancelled = () => signal?.aborted === true;
      let timedOut = false;
      const check = () => {
        if (cancelled()) throw new ChordsRunRecallError("CHORDS_RECALL_CANCELLED");
        if (budget.signal.aborted) timedOut = true;
      };
      /** Awaits a host operation, giving up at the request budget instead of hanging. */
      const bounded = async <T>(operation: () => Promise<T>): Promise<T | null> => {
        check();
        if (timedOut) return null;
        const outcome = await Promise.race([
          operation().then((value) => ({ value })),
          new Promise<null>((resolve) =>
            budget.signal.addEventListener("abort", () => resolve(null), { once: true }),
          ),
        ]);
        check();
        return outcome ? outcome.value : null;
      };
      const deny = () => new ChordsRunRecallError("CHORDS_RECALL_DENIED");
      const paused = () => new ChordsRunRecallError("CHORDS_RECALL_PAUSED");
      const allowed = async (): Promise<boolean> => {
        // Pause is checked first so a paused Chords gets the clear reason, not a generic denial.
        const running = await bounded(() =>
          deps.assertRuntimeRunning().then(
            () => "running" as const,
            (error: unknown) =>
              (error as { code?: unknown } | null)?.code === "BOT_RUNTIME_PAUSED"
                ? ("paused" as const)
                : ("denied" as const),
          ),
        );
        if (running === "paused") throw paused();
        if (running !== "running") return false;
        return (await bounded(() => deps.authorizeBot(botId))) === true;
      };
      const unavailable = (truncated: boolean): ChordsRunRecallResult => ({
        untrusted: true,
        notice: RUN_RECALL_NOTICE,
        outcome: "unavailable",
        coverage: { status: "unavailable", truncated },
        matches: [],
      });
      try {
        if (!(await allowed())) throw deny();
        const described = await bounded(() => deps.describeBot(botId));
        if (!(await allowed())) throw deny();
        if (!described) return unavailable(timedOut);
        // Metadata matching is unused (content matches only), so placement fields stay empty.
        const candidate = {
          agent: { id: botId, title: described.title ?? null },
          project: { workspaceName: null, projectName: "", checkout: { currentBranch: null } },
        } as unknown as AgentHistorySearchCandidate & { agent: { id: string } };
        const search = createConversationSearch<HistoryRecord>({
          ...deps.history,
          query,
          // Only the caller's own conversation can ever pass.
          authorize: async (id) =>
            id === botId &&
            (await deps.authorizeBot(botId)) &&
            (await deps.assertRuntimeRunning().then(
              () => true,
              () => false,
            )),
          isActive: () => !budget.signal.aborted && !cancelled(),
          signal,
        });
        const matched = await search.match(candidate);
        check();
        const current = matched ? await search.filterCurrent([matched]) : [];
        check();
        const coverage = search.coverage();
        // Final fence: nothing leaves after a revoke, delete or timeout in the last awaits.
        if (!(await allowed())) throw deny();
        if (budget.signal.aborted) return unavailable(true);
        const matches: ChordsRunRecallMatch[] = [];
        for (const row of current) {
          const content = row.contentMatch;
          if (!content || row.agent.id !== botId) continue;
          matches.push({
            source: content.source,
            excerpt: clampExcerpt(content.snippet),
            timestamp: content.timestamp ?? null,
            seq: content.seq ?? null,
            cachedAt: content.cachedAt,
          });
          if (matches.length >= RUN_RECALL_MAX_MATCHES) break;
        }
        const truncated = coverage.truncated || timedOut;
        if (coverage.status === "unavailable") return unavailable(truncated);
        return {
          untrusted: true,
          notice: RUN_RECALL_NOTICE,
          outcome: matches.length ? "matches" : "no_matches",
          coverage: { status: coverage.status, truncated },
          matches,
        };
      } catch (error) {
        if (error instanceof ChordsRunRecallError) throw error;
        if (cancelled() || (error as { name?: string })?.name === "AbortError")
          throw new ChordsRunRecallError("CHORDS_RECALL_CANCELLED");
        // History read failures are availability, never a successful empty search.
        await assertStillRunning(deps);
        if (!(await deps.authorizeBot(botId).catch(() => false))) throw deny();
        return unavailable(timedOut);
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}
