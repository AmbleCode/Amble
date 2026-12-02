import type { PastConversationSearchResult } from "./search-contracts.js";
import {
  createConversationSearch,
  type ConversationSearchOptions,
} from "../../conversations/conversation-search/index.js";
import type { AgentHistoryCacheRecord } from "../agent-history-cache/index.js";
import type { AgentHistorySearchCandidate } from "../../../server/agent-history-search.js";
import {
  AgentMemoryError,
  assertMemoryAccess,
  MemoryScanSchema,
  type MemoryAccess,
  type MemoryScanner,
} from "../../knowledge-and-memory/project-lessons/index.js";
import { boundedSearch } from "./deadline.js";

export interface PastConversationSearchPorts {
  /** Existing directory owner, caller-filtered and bounded to 64; never a host-wide enumeration. */
  listCandidates(
    access: MemoryAccess,
  ): Promise<{ candidates: AgentHistorySearchCandidate[]; truncated: boolean }>;
  history: Pick<
    ConversationSearchOptions<AgentHistoryCacheRecord & { internal?: boolean }>,
    "cache" | "readRecord" | "resolveProjectId"
  >;
  /** Existing Session visibility plus current project identity. Both must be checked live. */
  authorizeConversation(access: MemoryAccess, conversationId: string): Promise<boolean>;
  scanContent: MemoryScanner;
}
/** Reuses the authorized content-cache mechanism. No provider startup or second index. */
export async function searchPastConversations(
  ports: PastConversationSearchPorts,
  access: MemoryAccess,
  query: string,
  signal?: AbortSignal,
): Promise<PastConversationSearchResult> {
  return boundedSearch((activeSignal) => searchCached(ports, access, query, activeSignal), signal);
}
async function searchCached(
  ports: PastConversationSearchPorts,
  access: MemoryAccess,
  query: string,
  signal: AbortSignal,
): Promise<PastConversationSearchResult> {
  await assertMemoryAccess(access);
  if (access.scope.kind !== "project") throw new AgentMemoryError("DENIED");
  if (!query.trim() || query.length > 256) throw new AgentMemoryError("INVALID");
  const active = () => !signal?.aborted;
  const check = async () => {
    if (!active()) throw new AgentMemoryError("CANCELLED");
    await assertMemoryAccess(access);
  };
  await check();
  const listed = await ports.listCandidates(access);
  await check();
  if (listed.candidates.length > 64) throw new AgentMemoryError("LIMIT");
  const authorize = async (id: string) => {
    await check();
    if (!(await ports.authorizeConversation(access, id))) return false;
    await check();
    const record = await ports.history.readRecord(id);
    await check();
    if (!record || record.internal) return false;
    const projectId = await ports.history.resolveProjectId(record.workspaceId ?? null);
    await check();
    return (
      access.scope.kind === "project" &&
      projectId === access.scope.projectId &&
      (await ports.authorizeConversation(access, id))
    );
  };
  const search = createConversationSearch({
    ...ports.history,
    query,
    authorize,
    isActive: active,
    signal,
  });
  const candidates = [];
  for (const candidate of listed.candidates) {
    await check();
    if (!(await authorize(candidate.agent.id))) continue;
    const match = await search.match(candidate);
    if (match?.contentMatch) candidates.push(match);
  }
  const valid = await search.filterCurrent(candidates);
  const matches: PastConversationSearchResult["matches"] = [];
  for (const row of valid) {
    const content = row.contentMatch;
    if (!content || !(await authorize(row.agent.id))) continue;
    const scan = MemoryScanSchema.parse(
      await ports.scanContent(content.snippet, { source: "conversation-recall" }),
    );
    await check();
    matches.push({
      conversationId: row.agent.id,
      timestamp: content.timestamp ?? null,
      seq: content.seq ?? null,
      source: content.source,
      snippet: content.snippet,
      cachedAt: content.cachedAt,
      scan,
    });
  }
  // Re-run identity/cache and grant fences after every scanner await, for all results.
  const current = await search.filterCurrent(valid);
  const ids = new Set(current.filter((row) => row.contentMatch).map((row) => row.agent.id));
  for (const row of matches)
    if (!(await authorize(row.conversationId))) ids.delete(row.conversationId);
  await check();
  return {
    matches: matches.filter((row) => ids.has(row.conversationId)),
    coverage: {
      ...search.coverage(),
      truncated: listed.truncated || search.coverage().truncated,
      stale: true,
    },
  };
}
