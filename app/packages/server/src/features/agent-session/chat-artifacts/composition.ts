import type { Logger } from "pino";
import { CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS } from "@getpaseo/protocol/chat-artifacts";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { ensureAgentLoaded } from "../../../server/agent/agent-loading.js";
import type { AgentStorage, StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { AgentTimeline } from "../../../server/agent/timeline/index.js";
import type { DaemonDatabase } from "../../../server/database/index.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactStore } from "./store.js";

const SWEEP_MS = 60 * 60 * 1000;

function toChat(record: StoredAgentRecord): ArtifactChat {
  return {
    id: record.id,
    cwd: record.cwd,
    archivedAt: record.archivedAt ?? null,
    internal: record.internal === true,
    labels: record.labels ?? {},
  };
}

export function createHostChatArtifacts(input: {
  paseoHome: string;
  database: DaemonDatabase;
  timeline: AgentTimeline;
  agentManager: AgentManager;
  agentStorage: AgentStorage;
  retentionDays(): number | undefined;
  logger: Logger;
}): { service: ChatArtifactsService; dispose(): Promise<void> } {
  const logger = input.logger.child({ module: "chat-artifacts" });
  const service = new ChatArtifactsService({
    hostHome: input.paseoHome,
    store: new ChatArtifactStore(input.database),
    timeline: input.timeline,
    getChat: async (agentId) => {
      const record = await input.agentStorage.get(agentId);
      if (record) return toChat(record);
      // A chat that has not been written to storage yet.
      const live = input.agentManager.getAgent(agentId);
      return live
        ? {
            id: agentId,
            cwd: live.cwd,
            archivedAt: null,
            internal: live.internal === true,
            labels: live.labels ?? {},
          }
        : null;
    },
    listChats: async () => {
      const chats = new Map<string, ArtifactChat>();
      for (const record of await input.agentStorage.listAll()) chats.set(record.id, toChat(record));
      for (const agent of input.agentManager.listAgents({ includeInternal: true })) {
        if (chats.has(agent.id)) continue;
        chats.set(agent.id, {
          id: agent.id,
          cwd: agent.cwd,
          archivedAt: null,
          internal: agent.internal === true,
          labels: agent.labels ?? {},
        });
      }
      return [...chats.values()];
    },
    loadHistory: async (agentId) => {
      if (input.agentManager.getAgent(agentId)) return;
      await ensureAgentLoaded(agentId, {
        agentManager: input.agentManager,
        agentStorage: input.agentStorage,
        purpose: "history",
        logger,
      });
    },
    retentionDays: () => input.retentionDays() ?? CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS,
    warn: (error, message) => logger.warn({ err: error }, message),
  });
  const unsubscribe = input.agentManager.subscribe((event) => service.observe(event), {
    replayState: false,
  });
  // The agent manager owns chat close, archive, unarchive and delete; this is the one hook.
  const unsubscribeLifecycle = input.agentManager.subscribeAgentLifecycle((event) =>
    service.handleLifecycle(event),
  );
  const report = (error: unknown) =>
    logger.warn({ err: error }, "Chat artifact lifecycle work will retry");
  // Reconcile on start: missing/deleted chats, past-retention archives, closed tabs and
  // orphan copies are settled before the first request can rely on them.
  void service.reconcile().catch(report);
  const sweep = () => {
    void service
      .sweep()
      .catch((error) => logger.warn({ err: error }, "Chat artifact cleanup will retry"));
  };
  // Kept as a fallback for retention setting changes; lifecycle events drive the usual path.
  const repeat = setInterval(sweep, SWEEP_MS);
  repeat.unref?.();
  return {
    service,
    dispose: async () => {
      clearInterval(repeat);
      unsubscribe();
      unsubscribeLifecycle();
      await service.dispose();
    },
  };
}
