import type { Logger } from "pino";
import { CHAT_ARTIFACTS_DEFAULT_RETENTION_DAYS } from "@getpaseo/protocol/chat-artifacts";
import type { AgentManager } from "../../../server/agent/agent-manager.js";
import { ensureAgentLoaded } from "../../../server/agent/agent-loading.js";
import type { AgentStorage, StoredAgentRecord } from "../../../server/agent/agent-storage.js";
import type { AgentTimeline } from "../../../server/agent/timeline/index.js";
import type { DaemonDatabase } from "../../../server/database/index.js";
import { ChatArtifactsService, type ArtifactChat } from "./service.js";
import { ChatArtifactStore } from "./store.js";

const FIRST_SWEEP_MS = 5 * 60 * 1000;
const SWEEP_MS = 60 * 60 * 1000;

function toChat(record: StoredAgentRecord): ArtifactChat {
  return {
    id: record.id,
    cwd: record.cwd,
    archivedAt: record.archivedAt ?? null,
    internal: record.internal === true,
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
        ? { id: agentId, cwd: live.cwd, archivedAt: null, internal: live.internal === true }
        : null;
    },
    listChats: async () => (await input.agentStorage.listAll()).map(toChat),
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
  input.agentManager.setAgentStateDeletedListener((agentId) => service.purge(agentId));
  const sweep = () => {
    void service
      .sweep()
      .catch((error) => logger.warn({ err: error }, "Chat artifact cleanup will retry"));
  };
  const first = setTimeout(sweep, FIRST_SWEEP_MS);
  const repeat = setInterval(sweep, SWEEP_MS);
  first.unref?.();
  repeat.unref?.();
  return {
    service,
    dispose: async () => {
      clearTimeout(first);
      clearInterval(repeat);
      unsubscribe();
      await service.settled();
    },
  };
}
