import type {
  DaemonClient,
  FetchAgentHistoryOptions,
  FetchAgentsEntry,
} from "@getpaseo/client/internal/daemon-client";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { nameOnlyMatches } from "@/utils/name-only-matches";

export type ArchivedChatsClient = Pick<DaemonClient, "fetchAgentHistory">;

export interface ArchivedChatsScope {
  workspaceId?: string | null;
  cwd?: string | null;
}

export interface ArchivedChatsPage {
  entries: FetchAgentsEntry[];
  nextCursor: string | null;
}

interface ArchivedChatsListing extends ArchivedChatsScope {
  serverId: string | null;
  search: string;
  supportsSearch: boolean;
  includeActive?: boolean;
}

interface FetchArchivedChatsPageInput extends ArchivedChatsScope {
  client: ArchivedChatsClient;
  cursor: string | null;
  search: string;
  supportsSearch: boolean;
  includeActive?: boolean;
}

const HISTORY_SORT: NonNullable<FetchAgentHistoryOptions["sort"]> = [
  { key: "updated_at", direction: "desc" },
];

export function archivedChatsQueryKey(serverId: string | null) {
  return ["archived-chats", serverId] as const;
}

export function archivedChatsListingQueryKey(input: ArchivedChatsListing) {
  return [
    ...archivedChatsQueryKey(input.serverId),
    input.workspaceId ?? null,
    input.cwd ?? null,
    input.search.trim(),
    input.supportsSearch,
    Boolean(input.includeActive),
  ] as const;
}

function matchesScope(entry: FetchAgentsEntry, scope: ArchivedChatsScope): boolean {
  if (scope.workspaceId) return entry.agent.workspaceId === scope.workspaceId;
  if (scope.cwd) return entry.agent.cwd === scope.cwd;
  return true;
}

function matchesLocalSearch(entry: FetchAgentsEntry, search: string): boolean {
  const terms = [
    entry.agent.title,
    entry.agent.provider,
    entry.project?.projectName,
    entry.project?.workspaceName,
    entry.project?.checkout.currentBranch,
  ];
  return terms.some((value) => value?.toLowerCase().includes(search));
}

export async function fetchArchivedChatsPage(
  input: FetchArchivedChatsPageInput,
): Promise<ArchivedChatsPage> {
  const search = input.search.trim();
  const payload = await input.client.fetchAgentHistory({
    filter: { includeArchived: true },
    sort: HISTORY_SORT,
    page: { limit: 200, ...(input.cursor ? { cursor: input.cursor } : {}) },
    ...(input.supportsSearch && search ? { search } : {}),
  });
  const localSearch = input.supportsSearch ? "" : search.toLowerCase();
  const entries = nameOnlyMatches(payload.entries, search).filter((entry) => {
    if ((!input.includeActive && !entry.agent.archivedAt) || !matchesScope(entry, input))
      return false;
    return !localSearch || matchesLocalSearch(entry, localSearch);
  });
  return {
    entries,
    // The host paginates active and archived agents together. An empty filtered
    // page must retain its cursor so older archived chats remain reachable.
    nextCursor: payload.pageInfo.hasMore ? payload.pageInfo.nextCursor : null,
  };
}

export type HiddenChatIds = Readonly<Record<string, ReadonlySet<string>>>;

/** Layout exclusions are scoped to the exact host/workspace, including same-id peers. */
export function isHiddenChat(
  entry: FetchAgentsEntry,
  serverId: string | null,
  hidden: HiddenChatIds,
  moved: HiddenChatIds,
): boolean {
  if (!serverId || !entry.agent.workspaceId) return false;
  const key = buildWorkspaceTabPersistenceKey({ serverId, workspaceId: entry.agent.workspaceId });
  return Boolean(key && hidden[key]?.has(entry.agent.id) && !moved[key]?.has(entry.agent.id));
}

export function collectArchivedChats(pages: readonly ArchivedChatsPage[]): FetchAgentsEntry[] {
  const entries = new Map<string, FetchAgentsEntry>();
  for (const page of pages) {
    for (const entry of page.entries) {
      if (!entries.has(entry.agent.id)) entries.set(entry.agent.id, entry);
    }
  }
  return Array.from(entries.values());
}
