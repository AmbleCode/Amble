import { getParentAgentIdFromLabels } from "@getpaseo/protocol/agent-labels";
import { readBotAgentDescriptor } from "@getpaseo/protocol/bot-creation";
import type { ChatVisibilityIntent } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

// Uses the existing authenticated metadata RPC, persistence and directory broadcast.
// A change id distinguishes a fresh reopen from an earlier identical visibility value.
export const HOST_CHAT_VISIBILITY_LABEL = "amble.chat.visibility";
export type HostChatChange = ChatVisibilityIntent & { changeId: string };
export type HostChatPending = Record<string, HostChatChange>;
export interface HostChatAgent {
  id: string;
  workspaceId?: string;
  archivedAt?: unknown;
  labels?: Record<string, string>;
  createdAt?: Date;
}
export interface HostChatSession {
  client: {
    readonly isConnected: boolean;
    updateAgent(id: string, input: { labels: Record<string, string> }): Promise<unknown>;
  } | null;
  clientGeneration: number;
  hasHydratedAgents: boolean;
  agents: Map<string, HostChatAgent>;
}
export function hostChatChangeKey(change: ChatVisibilityIntent): string {
  return JSON.stringify([change.workspaceKey, change.agentId]);
}
export function hostChatLabel(change: HostChatChange): string {
  return JSON.stringify({ visible: change.visible, changeId: change.changeId });
}
function readVisibility(agent: HostChatAgent): boolean | undefined {
  const raw = agent.labels?.[HOST_CHAT_VISIBILITY_LABEL];
  if (!raw || raw.length > 256) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      value &&
      typeof value === "object" &&
      "visible" in value &&
      typeof value.visible === "boolean"
    )
      return value.visible;
  } catch {
    /* Older or malformed metadata retains ordinary root/subagent behavior. */
  }
  return undefined;
}
export interface HostChatSyncDependencies {
  sessions(): Record<string, HostChatSession>;
  pending(): HostChatPending;
  savePending(pending: HostChatPending): void;
  apply(intent: ChatVisibilityIntent): void;
  subscribeIntents(listener: (intent: ChatVisibilityIntent) => void): () => void;
  subscribeHosts(listener: () => void): () => void;
  changeId(): string;
}

/** Only explicit gestures are sent. Startup/reconnect consumes the host directory. */
export function startHostChatSync(deps: HostChatSyncDependencies): () => void {
  let closed = false;
  let applying = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const running = new Set<string>();
  const confirmed = new Map<
    string,
    {
      change: HostChatChange;
      previousLabel: string | undefined;
      client: HostChatSession["client"];
      generation: number;
    }
  >();
  const current = (serverId: string, session: HostChatSession) => {
    const next = deps.sessions()[serverId];
    return (
      !closed &&
      next?.client === session.client &&
      next.clientGeneration === session.clientGeneration &&
      next.hasHydratedAgents &&
      next.client?.isConnected
    );
  };
  function applyAgent(serverId: string, session: HostChatSession, agent: HostChatAgent) {
    if (!agent.workspaceId || agent.archivedAt) return;
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId,
      workspaceId: agent.workspaceId,
    });
    if (!workspaceKey) return;
    const key = hostChatChangeKey({ workspaceKey, agentId: agent.id, visible: true });
    const acknowledged = confirmed.get(key);
    if (
      acknowledged &&
      (agent.labels?.[HOST_CHAT_VISIBILITY_LABEL] !== acknowledged.previousLabel ||
        session.client !== acknowledged.client ||
        session.clientGeneration !== acknowledged.generation)
    )
      confirmed.delete(key);
    const local = deps.pending()[key] ?? confirmed.get(key)?.change;
    const visible =
      local?.visible ??
      readVisibility(agent) ??
      (getParentAgentIdFromLabels(agent.labels) && !readBotAgentDescriptor(agent.labels)
        ? undefined
        : true);
    if (visible !== undefined) deps.apply({ workspaceKey, agentId: agent.id, visible });
  }
  function applyHostLists() {
    if (closed) return;
    applying = true;
    try {
      for (const [serverId, session] of Object.entries(deps.sessions())) {
        if (!session.hasHydratedAgents || !session.client?.isConnected) continue;
        // Oldest first, so tabs open in the order their chats were created.
        const agents = [...session.agents.values()].sort(
          (a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0),
        );
        for (const agent of agents) applyAgent(serverId, session, agent);
      }
    } finally {
      applying = false;
    }
  }
  function schedule(delay = 0) {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }
  function flush() {
    if (closed) return;
    for (const [serverId, session] of Object.entries(deps.sessions())) {
      if (running.has(serverId) || !current(serverId, session) || !session.client) continue;
      const changes = Object.entries(deps.pending()).filter(([, change]) => {
        const agent = session.agents.get(change.agentId);
        return (
          agent &&
          !agent.archivedAt &&
          agent.workspaceId &&
          buildWorkspaceTabPersistenceKey({ serverId, workspaceId: agent.workspaceId }) ===
            change.workspaceKey
        );
      });
      if (!changes.length) continue;
      running.add(serverId);
      void (async () => {
        try {
          for (const [key, change] of changes) {
            if (!current(serverId, session)) break;
            // A newer gesture replaces an unsent older one.
            if (deps.pending()[key] !== change) continue;
            const previousLabel = deps.sessions()[serverId]?.agents.get(change.agentId)?.labels?.[
              HOST_CHAT_VISIBILITY_LABEL
            ];
            await session.client!.updateAgent(change.agentId, {
              labels: { [HOST_CHAT_VISIBILITY_LABEL]: hostChatLabel(change) },
            });
            if (!current(serverId, session)) break;
            if (deps.pending()[key] === change) {
              const pending = { ...deps.pending() };
              delete pending[key];
              confirmed.set(key, {
                change,
                previousLabel,
                client: session.client,
                generation: session.clientGeneration,
              });
              deps.savePending(pending);
            }
          }
        } catch {
          // Keep the exact gesture for reconnect/retry; never substitute a snapshot.
        } finally {
          running.delete(serverId);
          if (!closed) {
            applyHostLists();
            schedule(2000);
          }
        }
      })();
    }
    if (Object.keys(deps.pending()).length) schedule(2000);
  }
  const stopIntents = deps.subscribeIntents((intent) => {
    if (closed || applying) return;
    const change = { ...intent, changeId: deps.changeId() };
    const key = hostChatChangeKey(change);
    confirmed.delete(key);
    deps.savePending({ ...deps.pending(), [key]: change });
    schedule();
  });
  const stopHosts = deps.subscribeHosts(() => {
    applyHostLists();
    schedule();
  });
  applyHostLists();
  schedule();
  return () => {
    closed = true;
    clearTimeout(timer);
    stopIntents();
    stopHosts();
  };
}
