import { useCallback, useEffect, useState } from "react";
import type {
  ConnectorAvailabilityFileState,
  ConnectorsAvailabilityResponse,
} from "@getpaseo/protocol/connectors";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

interface AvailabilityClient {
  getConnectorAvailability(agentId: string): Promise<ConnectorsAvailabilityResponse["payload"]>;
  setConnectorAvailability(
    agentId: string,
    connectorId: string,
    enabled: boolean,
  ): Promise<ConnectorsAvailabilityResponse["payload"]>;
}

export interface ConnectorAgentAvailabilityState {
  supported: boolean;
  loading: boolean;
  enforceable: boolean;
  reason?: "unsupported_provider" | "withheld" | "unknown_agent";
  fileState: ConnectorAvailabilityFileState;
  enabled: boolean;
  pending: boolean;
  error: string | null;
  setEnabled(next: boolean): void;
}

/**
 * Reads and toggles the host-enforced "Available to this agent" switch for one connector.
 * Returns `supported: false` when no agentId is supplied or the host does not advertise
 * `connectorAgentAvailability`.
 */
export function useConnectorAvailability(input: {
  serverId: string;
  agentId?: string;
  connectorId: string;
  enabled: boolean;
}): ConnectorAgentAvailabilityState {
  const { serverId, agentId, connectorId } = input;
  const featureSupported = useHostFeature(serverId, "connectorAgentAvailability");
  const connected = useHostRuntimeIsConnected(serverId);
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as AvailabilityClient | null;
  const supported = Boolean(agentId && featureSupported && connected && canManage && client);

  const [loading, setLoading] = useState(false);
  const [enforceable, setEnforceable] = useState(false);
  const [reason, setReason] = useState<
    "unsupported_provider" | "withheld" | "unknown_agent" | undefined
  >(undefined);
  const [fileState, setFileState] = useState<ConnectorAvailabilityFileState>("missing");
  const [disabledIds, setDisabledIds] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!input.enabled || !supported || !agentId || !client) return;
    let alive = true;
    setLoading(true);
    setError(null);
    void client
      .getConnectorAvailability(agentId)
      .then((payload) => {
        if (!alive) return payload;
        setEnforceable(payload.enforceable);
        setReason(payload.reason);
        setFileState(payload.fileState);
        setDisabledIds(payload.disabledConnectorIds);
        if (payload.diagnostic) setError(payload.diagnostic);
        return payload;
      })
      .catch(() => {
        if (!alive) return;
        setEnforceable(false);
        setError("CONNECTOR_UNAVAILABLE");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [agentId, client, input.enabled, supported]);

  const setEnabled = useCallback(
    (next: boolean) => {
      if (!supported || !agentId || !client || pending || !enforceable) return;
      setPending(true);
      setError(null);
      void client
        .setConnectorAvailability(agentId, connectorId, next)
        .then((payload) => {
          setEnforceable(payload.enforceable);
          setReason(payload.reason);
          setFileState(payload.fileState);
          setDisabledIds(payload.disabledConnectorIds);
          if (payload.diagnostic) setError(payload.diagnostic);
          return payload;
        })
        .catch(() => {
          setError("CONNECTOR_STORE_UNAVAILABLE");
        })
        .finally(() => setPending(false));
    },
    [agentId, client, connectorId, enforceable, pending, supported],
  );

  return {
    supported,
    loading,
    enforceable,
    reason,
    fileState,
    enabled: fileState !== "unreadable" && !disabledIds.includes(connectorId),
    pending,
    error,
    setEnabled,
  };
}
