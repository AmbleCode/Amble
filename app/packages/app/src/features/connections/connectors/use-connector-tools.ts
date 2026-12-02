import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import type { ConnectorToolsState } from "./tool-list";

export function connectorToolsQueryKey(serverId: string, connectorId: string, epoch: string) {
  return ["connectors", "tools", serverId, connectorId, epoch] as const;
}

/**
 * The tools one connected app reports on the selected computer (ADR-0334). Asked only while the
 * sheet is open for an Owner on a host that serves the list; `epoch` changes with each new
 * connection so a reconnect is read again. The answer is kept per computer and app.
 */
export function useConnectorTools(input: {
  serverId: string;
  connectorId: string;
  epoch: string;
  enabled: boolean;
}): { state: ConnectorToolsState; retry(): void } {
  const { serverId, connectorId, epoch } = input;
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "connectorTools");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const active = input.enabled && connected && supported && canManage && !!client;
  const queryKey = useMemo(
    () => connectorToolsQueryKey(serverId, connectorId, epoch),
    [serverId, connectorId, epoch],
  );
  const query = useFetchQuery({
    queryKey,
    queryFn: async () => {
      if (!client) throw new Error(CONNECTOR_DIAGNOSTIC_CODES.UNAVAILABLE);
      const response = await client.listConnectorTools(connectorId);
      if (response.diagnostic) throw new Error(response.diagnostic);
      return { tools: response.tools, partial: response.partial };
    },
    enabled: active,
    dataShape: "value",
    staleTimeMs: 5 * 60_000,
    retry: false,
  });
  const queryClient = useQueryClient();
  const retry = useCallback(() => {
    void queryClient.resetQueries({ queryKey, exact: true });
  }, [queryClient, queryKey]);

  const state = ((): ConnectorToolsState => {
    if (!connected) return { kind: "offline" };
    if (!supported) return { kind: "olderHost" };
    if (!canManage) return { kind: "denied" };
    if (query.isError) return { kind: "error", code: errorCode(query.error) };
    if (!query.data) return { kind: "loading" };
    return { kind: "ready", tools: query.data.tools, partial: query.data.partial };
  })();
  return { state, retry };
}

function errorCode(error: unknown): string {
  if (error instanceof Error && error.message.startsWith("CONNECTOR_")) return error.message;
  return CONNECTOR_DIAGNOSTIC_CODES.TOOLS_FAILED;
}
