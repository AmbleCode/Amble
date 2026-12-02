import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { useHostLinks } from "../host-sync/links";
import { noteBotConversations, type ListedBots } from "./archived";

const HISTORY_PAGES = 100;

type Client = NonNullable<
  NonNullable<ReturnType<ReturnType<typeof getHostRuntimeStore>["getSnapshot"]>>["client"]
>;

/** One computer's whole history, noted and collected by id. False when it did not reach the end. */
async function readHistory(client: Client, archived: Map<string, boolean>, seen: Set<string>) {
  let cursor: string | undefined;
  for (let page = 0; page < HISTORY_PAGES; page += 1) {
    const result = await client.fetchAgentHistory({
      filter: {
        includeArchived: true,
        ...(client.supportsBackgroundWorkspaces() ? { includeBackground: true } : {}),
      },
      // Oldest first, so a conversation started during the read is still reached.
      sort: [{ key: "created_at", direction: "asc" }],
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    const agents = result.entries.map((entry) => entry.agent);
    for (const agent of agents) seen.add(agent.id);
    noteBotConversations(archived, agents);
    if (!result.pageInfo.hasMore) return true;
    const next = result.pageInfo.nextCursor;
    if (!next || next === cursor) return false;
    cursor = next;
  }
  return false;
}

/**
 * For each Bot named by a conversation on these computers: whether all of them are archived. History
 * leaves out a conversation whose workspace is gone, so those this device once imported (`receipts`,
 * `[serverId, agentId]` keys) are also asked about one by one. Null unless every linked computer was
 * read to the end, since an unread one may hold a live conversation.
 */
export async function archivedBotHistories(listed: ListedBots, receipts: readonly string[]) {
  const runtime = getHostRuntimeStore();
  const links = Object.entries(useHostLinks.getState().links);
  if (links.some(([serverId, link]) => link.kind === "linked" && !listed.has(serverId)))
    return null;
  const archived = new Map<string, boolean>();
  const imported = receipts.map((key) => JSON.parse(key) as [string, string]);
  for (const serverId of listed.keys()) {
    const current = runtime.getSnapshot(serverId);
    const client = current?.client;
    if (!client || !isHostRuntimeConnected(current)) return null;
    const seen = new Set<string>();
    if (!(await readHistory(client, archived, seen))) return null;
    for (const [owner, agentId] of imported) {
      if (owner !== serverId || seen.has(agentId)) continue;
      const result = await client.fetchAgent({ agentId, timeout: 10000 });
      if (result) noteBotConversations(archived, [result.agent]);
    }
  }
  return archived;
}
