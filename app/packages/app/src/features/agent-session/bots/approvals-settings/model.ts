/**
 * Everything the Owner has let a Bot do without asking, gathered from the host's existing answers:
 * saved "allow" answers for connections and the computer, tools with Ask first off, and connection
 * modes set to Always allow. Nothing here decides access; each row is turned off by the request the
 * Bot's own settings already send, and the computer checks it.
 */
import type {
  BotAccessRequest,
  BotAccessResult,
  BotAskKind,
  BotConnectionsRequest,
  BotConnectionsResult,
  BotConnectionTarget,
} from "@getpaseo/protocol/bot-connections";
import type {
  BotComputerPolicyRequest,
  BotComputerPolicyResult,
  BotComputerTarget,
} from "@getpaseo/protocol/bot-computer";

export interface ApprovalsPorts {
  connections(request: BotConnectionsRequest): Promise<BotConnectionsResult>;
  computer(request: BotComputerPolicyRequest): Promise<BotComputerPolicyResult>;
  access(request: BotAccessRequest): Promise<BotAccessResult>;
}

/** One Bot conversation on this computer that answers can be read and turned off through. */
export interface ApprovalsChat {
  botId: string;
  target: BotConnectionTarget;
  /** Set when the Bot has a computer on this host, so it may hold saved computer answers. */
  computer: BotComputerTarget | null;
}

export type AllowedItem = { key: string; botId: string | null } & (
  | {
      type: "connection-answer";
      target: BotConnectionTarget;
      id: string;
      scope: "conversation" | "always";
      name: string;
      kind: "delete" | "send" | "post";
      lastUsedAt?: number;
    }
  | {
      type: "computer-answer";
      target: BotComputerTarget;
      id: string;
      name: string;
      kind: "delete" | "send" | "post";
      lastUsedAt?: number;
    }
  | {
      type: "tool";
      target: BotConnectionTarget;
      serverName: string;
      toolName: string;
      enabled: boolean;
      name: string;
    }
  | { type: "mode"; scope: "host" | "bot" }
);

/** A kind set to ask every time holds a saved answer or an Ask-first-off tool back until it is off. */
export function pausedBy(item: AllowedItem, askKinds: readonly BotAskKind[]): boolean {
  if (item.type === "mode") return false;
  // A tool listed as running without asking is never a delete, send or post: those always ask.
  const kind = item.type === "tool" ? "other" : item.kind;
  return askKinds.includes(kind);
}

export interface AllowedList {
  items: AllowedItem[];
  /** Something could not be read, so the list is never presented as everything. */
  incomplete: boolean;
}

export async function loadAllowed(
  chats: readonly ApprovalsChat[],
  ports: ApprovalsPorts,
): Promise<AllowedList> {
  const items = new Map<string, AllowedItem>();
  let incomplete = false;
  const add = (item: AllowedItem) => {
    if (!items.has(item.key)) items.set(item.key, item);
  };
  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch {
      incomplete = true;
    }
  };

  await attempt(async () => {
    const { access } = await ports.access({ action: "access_read" });
    if (access.host.mode === "allowed")
      add({ key: "mode:host", botId: null, type: "mode", scope: "host" });
    for (const bot of access.bots)
      if (bot.mode === "allowed")
        add({ key: `mode:${bot.dotId}`, botId: bot.dotId, type: "mode", scope: "bot" });
  });

  // One at a time: a computer with many Bots is never sent a burst of requests.
  const listedTools = new Set<string>();
  for (const { botId, target, computer } of chats) {
    await attempt(async () => {
      const result = await ports.connections({ action: "snapshot", target });
      if (result.type !== "snapshot") return;
      const { standing, servers, binding } = result.snapshot;
      if (standing?.unavailable) incomplete = true;
      for (const entry of standing?.entries ?? [])
        add({
          key: `connection:${entry.id}`,
          botId,
          type: "connection-answer",
          target,
          id: entry.id,
          scope: entry.scope,
          name: `${entry.serverName} / ${entry.toolName}`,
          kind: entry.kind,
          lastUsedAt: entry.lastUsedAt,
        });
      // A tool's settings belong to the Bot, so one conversation lists them for all.
      if (!binding || listedTools.has(botId)) return;
      listedTools.add(botId);
      for (const server of servers) {
        if (!server.enabled || !server.toolCount) continue;
        await attempt(async () => {
          const read = await ports.connections({
            action: "read_catalog",
            target,
            serverName: server.name,
          });
          if (read.type !== "catalog") return;
          for (const tool of read.catalog.tools)
            if (tool.enabled && !tool.requiresApproval)
              add({
                key: `tool:${botId}:${server.name}:${tool.name}`,
                botId,
                type: "tool",
                target,
                serverName: server.name,
                toolName: tool.name,
                enabled: tool.enabled,
                name: `${server.name} / ${tool.name}`,
              });
        });
      }
    });
    if (!computer) continue;
    await attempt(async () => {
      const result = await ports.computer({ action: "policy_read", ...computer });
      for (const entry of result.standing ?? [])
        add({
          key: `computer:${entry.id}`,
          botId,
          type: "computer-answer",
          target: computer,
          id: entry.id,
          name: entry.host ? `${entry.verb} · ${entry.host}` : entry.verb,
          kind: entry.kind,
          lastUsedAt: entry.lastUsedAt,
        });
    });
  }
  return { items: [...items.values()], incomplete };
}

/** Take back one thing. Revisions are read just before, so a change made elsewhere is refused. */
export async function revokeAllowed(item: AllowedItem, ports: ApprovalsPorts): Promise<void> {
  if (item.type === "connection-answer") {
    await ports.connections({
      action: "revoke_standing",
      target: item.target,
      standingId: item.id,
    });
    return;
  }
  if (item.type === "computer-answer") {
    await ports.computer({
      action: "policy_revoke_standing",
      ...item.target,
      standingId: item.id,
    });
    return;
  }
  if (item.type === "tool") {
    const read = await ports.connections({
      action: "read_catalog",
      target: item.target,
      serverName: item.serverName,
    });
    if (read.type !== "catalog") throw new Error("BOT_CONNECTIONS_UNAVAILABLE");
    await ports.connections({
      action: "set_tool",
      target: item.target,
      serverName: item.serverName,
      toolName: item.toolName,
      expectedRevision: read.catalog.revision,
      enabled: item.enabled,
      requiresApproval: true,
    });
    return;
  }
  const { access } = await ports.access({ action: "access_read" });
  await ports.access(
    item.scope === "host"
      ? { action: "access_set_host", expectedRevision: access.revision, mode: "ask" }
      : {
          action: "access_set_bot",
          expectedRevision: access.revision,
          dotId: item.botId!,
          mode: "ask",
        },
  );
}
