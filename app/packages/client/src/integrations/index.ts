import type { DaemonClient } from "../daemon-client.js";
import type {
  IntegrationContextReadResult,
  IntegrationConnectionStatus,
} from "@getpaseo/protocol/messages";

export interface PaseoIntegrationActions {
  /** Saved credential presence, not proof of provider access. */
  list(): Promise<IntegrationConnectionStatus[]>;
  /** Explicit, bounded link read. The host requires daemon.manage; no agent is started. */
  read(url: string): Promise<IntegrationContextReadResult>;
}

export function createIntegrationActions(
  client: Pick<DaemonClient, "listIntegrationConnections" | "readIntegrationContext">,
): PaseoIntegrationActions {
  return {
    list: async () => (await client.listIntegrationConnections()).connections,
    read: (url) => client.readIntegrationContext(url),
  };
}
