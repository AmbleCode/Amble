import type { AgentSession } from "../agent-sdk-types.js";
import type { StoredAgentRecord } from "../agent-storage.js";

/** A host snapshot with no native process, including chats never sent to a provider. */
export function storedHistorySession(record: StoredAgentRecord): AgentSession {
  const mutation = async (): Promise<never> => {
    throw new Error("History must be promoted before starting provider work");
  };
  return {
    provider: record.provider,
    id: record.persistence?.sessionId ?? null,
    capabilities: {
      supportsStreaming: false,
      supportsSessionPersistence: true,
      supportsDynamicModes: false,
      supportsMcpServers: false,
      supportsReasoningStream: false,
      supportsToolInvocations: false,
    },
    controls: record.controls,
    run: mutation,
    startTurn: mutation,
    subscribe: () => () => {},
    async *streamHistory() {},
    getRuntimeInfo: async () =>
      record.runtimeInfo ?? {
        provider: record.provider,
        sessionId: null,
        model: record.config?.model ?? null,
      },
    getAvailableModes: async () => [],
    getCurrentMode: async () => record.lastModeId ?? null,
    getPendingPermissions: () => [],
    setMode: mutation,
    respondToPermission: mutation,
    describePersistence: () => record.persistence ?? null,
    close: async () => {},
    interrupt: async () => {},
    listCommands: async () => [],
  };
}
