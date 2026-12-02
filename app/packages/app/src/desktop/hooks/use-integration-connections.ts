import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type {
  IntegrationConnectionProvider,
  IntegrationConnectionStatus,
} from "@getpaseo/protocol/messages";
import { useFetchQuery } from "@/data/query";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

export function integrationConnectionsQueryKey(serverId: string | null) {
  return ["integrations", "connections", serverId] as const;
}

interface UseIntegrationConnectionsResult {
  connections: IntegrationConnectionStatus[] | null;
  isLoading: boolean;
  /** Whether the selected host advertises the integration-connection RPCs. */
  supported: boolean;
  supportsProvider: (provider: IntegrationConnectionProvider) => boolean;
  save: (provider: IntegrationConnectionProvider, token: string) => Promise<void>;
  remove: (provider: IntegrationConnectionProvider) => Promise<void>;
}

/**
 * Read and update the host's integration connections. Tokens travel to the host
 * only; the response carries connection status, never the credential.
 */
export function useIntegrationConnections(
  serverId: string | null,
): UseIntegrationConnectionsResult {
  const { t } = useTranslation();
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId ?? "");
  const isConnected = useHostRuntimeIsConnected(serverId ?? "");
  const supported = useHostFeature(serverId, "integrationsConnections");
  const queryClient = useQueryClient();
  const queryKey = useMemo(() => integrationConnectionsQueryKey(serverId), [serverId]);

  const query = useFetchQuery({
    queryKey,
    enabled: Boolean(visible && serverId && client && isConnected && supported),
    dataShape: "value",
    staleTimeMs: 10_000,
    queryFn: async () => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const result = await client.listIntegrationConnections();
      return result.connections;
    },
  });

  const supportsProvider = useCallback(
    (provider: IntegrationConnectionProvider) =>
      supported &&
      (provider === "slack" ||
        provider === "microsoft-teams" ||
        query.data?.some((connection) => connection.provider === provider) === true),
    [supported, query.data],
  );

  const save = useCallback(
    async (provider: IntegrationConnectionProvider, token: string) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (!supportsProvider(provider)) {
        throw new Error(t("settings.integrations.connection.updateHost"));
      }
      await client.saveIntegrationConnection({ provider, token });
      await queryClient.invalidateQueries({ queryKey });
    },
    [client, queryClient, queryKey, supportsProvider, t],
  );

  const remove = useCallback(
    async (provider: IntegrationConnectionProvider) => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      if (!supportsProvider(provider)) {
        throw new Error(t("settings.integrations.connection.updateHost"));
      }
      await client.removeIntegrationConnection({ provider });
      await queryClient.invalidateQueries({ queryKey });
    },
    [client, queryClient, queryKey, supportsProvider, t],
  );

  return {
    connections: query.data ?? null,
    isLoading: query.isLoading,
    supported,
    supportsProvider,
    save,
    remove,
  };
}
