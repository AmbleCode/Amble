import type { DaemonClient } from "../daemon-client.js";
import type {
  IntegrationContextReadResult,
  IntegrationConnectionStatus,
} from "@amble/protocol/messages";

export interface AmbleIntegrationActions {
  /** Saved credential presence, not proof of provider access. */
  list(): Promise<IntegrationConnectionStatus[]>;
  /** Explicit, bounded link read. The host requires daemon.manage; no agent is started. */
  read(url: string): Promise<IntegrationContextReadResult>;
}

export function createIntegrationActions(
  client: Pick<DaemonClient, "listIntegrationConnections" | "readIntegrationContext">,
): AmbleIntegrationActions {
  return {
    list: async () => (await client.listIntegrationConnections()).connections,
    read: (url) => client.readIntegrationContext(url),
  };
}
