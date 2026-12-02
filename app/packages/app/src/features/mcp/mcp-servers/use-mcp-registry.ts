// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import type { McpServerRegistry, McpServerSummary } from "@getpaseo/protocol/mcp-registry";

import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelVisible } from "@/components/settings/panel-visibility";

/**
 * The connected-tools list, read through the feature's own RPC rather than
 * `daemon.config`. The host requires `daemon.manage` for it because a registry entry
 * carries credentials, and the host returns summaries with secret values masked.
 */

export interface McpRegistryWriteFailure {
  code: string;
  name?: string;
  diagnostic?: string;
}

export interface UseMcpRegistryResult {
  servers: McpServerSummary[];
  isLoading: boolean;
  error: string | null;
  supported: boolean;
  canManage: boolean;
  isConnected: boolean;
  refresh(): void;
  save(input: {
    servers?: McpServerRegistry;
    removeServers?: string[];
  }): Promise<{ ok: true } | { ok: false; failure: McpRegistryWriteFailure }>;
}

function mcpRegistryQueryKey(serverId: string | null): readonly [string, string] {
  return ["mcp-registry", serverId ?? ""];
}

export function useMcpRegistry(
  serverId: string,
  options: { canManage: boolean } = { canManage: true },
): UseMcpRegistryResult {
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "mcpServers");
  const panelActive = usePanelVisible();
  const queryClient = useQueryClient();
  const [writeError, setWriteError] = useState<McpRegistryWriteFailure | null>(null);

  const queryKey = useMemo(() => mcpRegistryQueryKey(serverId), [serverId]);
  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: 0,
    queryKey,
    // A hidden tab must not hold a poll open, and an unsupported host has nothing to list.
    enabled: supported && isConnected && options.canManage && panelActive,
    queryFn: async () => {
      if (!client) throw new Error("NO_CLIENT");
      const response = await client.listMcpRegistry();
      return response.servers;
    },
  });

  const refresh = useCallback(() => {
    setWriteError(null);
    void queryClient.invalidateQueries({ queryKey });
  }, [queryClient, queryKey]);

  // A host switch or a lost connection must not leave another host's tools on screen.
  useEffect(() => {
    setWriteError(null);
  }, [serverId]);

  const save = useCallback<UseMcpRegistryResult["save"]>(
    async (input) => {
      if (!client) return { ok: false, failure: { code: "OFFLINE" } };
      setWriteError(null);
      try {
        const response = await client.setMcpRegistry(input);
        if (!response.ok) {
          const failure: McpRegistryWriteFailure = {
            code: response.errorCode ?? "UNKNOWN",
            ...(response.errorName ? { name: response.errorName } : {}),
            ...(response.diagnostic ? { diagnostic: response.diagnostic } : {}),
          };
          setWriteError(failure);
          return { ok: false, failure };
        }
        queryClient.setQueryData(queryKey, response.servers);
        return { ok: true };
      } catch (error) {
        const failure: McpRegistryWriteFailure = {
          code: "REQUEST_FAILED",
          ...(error instanceof Error ? { diagnostic: error.message } : {}),
        };
        setWriteError(failure);
        return { ok: false, failure };
      }
    },
    [client, queryClient, queryKey],
  );

  return {
    servers: query.data ?? [],
    isLoading: query.isLoading,
    error: writeError?.diagnostic ?? (query.error instanceof Error ? query.error.message : null),
    supported,
    canManage: options.canManage,
    isConnected,
    refresh,
    save,
  };
}
