import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { CrossHostAgentDiscoveryHost } from "@getpaseo/protocol/cross-host-agent-bridge";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";

export type CrossHostBot = NonNullable<CrossHostAgentDiscoveryHost["bots"]>[number];

type ListedAgent = Awaited<ReturnType<DaemonClient["fetchAgents"]>>["entries"][number];

const PAGE_SIZE = 200;
const MAX_PAGES = 10;
const ROLE_CHARACTERS = 120;
/** A project Coordinator is not listed as a Bot, on this computer or another. */
const COORDINATOR_PREFIX = "coordinator-";

async function listAgents(client: DaemonClient, check: () => Promise<void>) {
  const entries: ListedAgent[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const result: Awaited<ReturnType<DaemonClient["fetchAgents"]>> = await client.fetchAgents({
      filter: { includeArchived: false, includeBackground: true },
      page: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
    });
    await check();
    entries.push(...result.entries);
    cursor = result.pageInfo.hasMore ? result.pageInfo.nextCursor : null;
    if (!cursor) return { entries, complete: true };
  }
  return { entries, complete: false };
}

/** That computer's own Bots document: a Bot made in the app has no label on its agent. */
async function readDocument(client: DaemonClient): Promise<BotDocument | null> {
  if (client.getLastServerInfoMessage()?.features?.botSync !== true) return null;
  const result = await client.bots({ action: "get" });
  return result.type === "document" ? result.document : null;
}

function matchBots(
  serverId: string,
  agents: ListedAgent[],
  document: BotDocument | null,
  projects: ReadonlyMap<string, string>,
) {
  const open = agents.filter(
    ({ agent }) => agent.workspaceId && !agent.internal && !agent.archivedAt,
  );
  const byId = new Map(open.map((entry) => [entry.agent.id, entry]));
  const found = new Map<string, { entry: ListedAgent; name: string; role: string }>();
  // Labelled Bots first: theirs is the conversation the computer itself lists.
  for (const entry of open) {
    const descriptor = readBotAgentDescriptor(entry.agent.labels);
    if (!descriptor) continue;
    const row = document?.bots.find((bot) => bot.id === descriptor.dotId);
    found.set(descriptor.dotId, {
      entry,
      name: entry.agent.title ?? row?.name ?? descriptor.name,
      role: row?.instructions || descriptor.instructions,
    });
  }
  for (const chat of document?.chats ?? []) {
    if (chat.serverId !== serverId || !chat.agentId) continue;
    if (chat.dotId.startsWith(COORDINATOR_PREFIX) || found.has(chat.dotId)) continue;
    const entry = byId.get(chat.agentId);
    const row = document?.bots.find((bot) => bot.id === chat.dotId);
    if (entry && row)
      found.set(chat.dotId, { entry, name: row.name, role: row.instructions ?? "" });
  }
  return [...found.values()].flatMap(({ entry, name, role }) => {
    const projectId = entry.project ? projects.get(entry.project.projectKey) : undefined;
    return projectId ? [{ agent: entry.agent, name, role, projectId }] : [];
  });
}

/** Reads one computer's Bots. `check` re-proves authority and the connection after each read. */
export async function readHostBots(input: {
  client: DaemonClient;
  serverId: string;
  check(): Promise<void>;
  compact(text: string): string;
}): Promise<{ bots: CrossHostBot[]; complete: boolean }> {
  const { client, serverId, check, compact } = input;
  const listedProjects = await client.listProjects();
  await check();
  const projects = new Map(
    listedProjects.projects.flatMap((project) =>
      project.projectKey ? [[project.projectKey, project.projectId] as const] : [],
    ),
  );
  const agents = await listAgents(client, check);
  const document = await readDocument(client);
  await check();
  const bots = matchBots(serverId, agents.entries, document, projects).map(
    ({ agent, name, role, projectId }) => {
      const bot: CrossHostBot = {
        name: compact(name),
        projectId,
        workspaceId: agent.workspaceId!,
        agentId: agent.id,
        status: agent.status,
      };
      const summary = compact(role).slice(0, ROLE_CHARACTERS).trim();
      if (summary) bot.role = summary;
      return bot;
    },
  );
  return { bots, complete: agents.complete };
}

/** Keeps the reply inside its share of the budget: roles go first, then whole Bots. */
export function fitBots(host: CrossHostAgentDiscoveryHost, budget: number) {
  const bots = host.bots ?? [];
  const fits = (rows: CrossHostBot[]) =>
    JSON.stringify({ ...host, bots: rows }).length <= budget && rows.length <= 100;
  if (fits(bots)) return host;
  const names = bots.map(({ role: _role, ...bot }) => bot);
  let count = names.length;
  while (count > 0 && !fits(names.slice(0, count))) count--;
  return {
    ...host,
    bots: names.slice(0, count),
    ...(count < names.length ? { code: "CROSS_HOST_DISCOVERY_PARTIAL" } : {}),
  };
}
