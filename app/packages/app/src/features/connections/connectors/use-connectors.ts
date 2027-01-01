import { useMemo } from "react";
import type {
  ConnectorAccountAction,
  ConnectorAccountSummary,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";

export interface ConnectorsCatalogue {
  rows: ConnectorRow[];
  diagnostic?: string;
}

export interface ConnectorsManageInput {
  connectorId: string;
  action: ConnectorAccountAction;
  key?: string;
  clientId?: string;
  clientSecret?: string;
  /** Sent only to a host that advertises `connectorOauthOptions`. */
  callbackPort?: number;
  reuseClient?: boolean;
  /** Sent only for an app whose summary carries `deviceSignIn`. */
  deviceSignIn?: boolean;
  /** Sent only when targeting one saved account or adding another account. */
  accountId?: string;
  accountLabel?: string;
  addAccount?: boolean;
}

export interface ConnectorsManageResult {
  connectorId: string;
  ok: boolean;
  account: ConnectorAccountSummary;
  diagnostic?: string;
}

/** The only host calls this screen makes. Endpoints and credentials never come from here. */
export interface ConnectorsPort {
  load(): Promise<ConnectorsCatalogue>;
  manage(input: ConnectorsManageInput): Promise<ConnectorsManageResult>;
}

export interface ConnectorsPortState {
  port: ConnectorsPort | null;
  supported: boolean;
  connected: boolean;
  canManage: boolean;
  computerName: string;
  /** The host takes a fixed sign-in return port and can reuse the client it kept. */
  oauthOptions: boolean;
  /** The host enforces per-agent connector availability switches. */
  agentAvailability: boolean;
  /** The host supports adding and removing multiple accounts per connector. */
  multiAccount: boolean;
}

/**
 * Resolves the selected computer's client, capability and live authority. The catalogue is
 * readable only by an Owner on a host that advertises it; everything else gets a truthful
 * unavailable state from the screen.
 */
export function useConnectorsPort(serverId: string): ConnectorsPortState {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "connectors");
  // COMPAT(connectorOauthOptions): remove the gate after 2027-12-05.
  const oauthOptions = useHostFeature(serverId, "connectorOauthOptions");
  const agentAvailability = useHostFeature(serverId, "connectorAgentAvailability");
  const multiAccount = useHostFeature(serverId, "connectorMultiAccount");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const computerName = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.hostname?.trim() || "",
  );
  const port = useMemo<ConnectorsPort | null>(() => {
    if (!client || !supported) return null;
    return {
      load: async () => {
        const response = await client.listConnectors();
        return {
          rows: response.connectors,
          ...(response.diagnostic ? { diagnostic: response.diagnostic } : {}),
        };
      },
      manage: (input) => client.manageConnector(input),
    };
  }, [client, supported]);
  return {
    port,
    supported,
    connected,
    canManage,
    computerName,
    oauthOptions,
    agentAvailability,
    multiAccount,
  };
}
