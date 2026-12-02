// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { useReplicaQuery } from "@/data/query";
import { daemonConfigQueryKey } from "@/data/daemon-config";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

interface UseDaemonConfigResult<Config = MutableDaemonConfig> {
  config: Config | null;
  isLoading: boolean;
  patchConfig: (patch: MutableDaemonConfigPatch) => Promise<MutableDaemonConfig | undefined>;
}

/**
 * Every config push replaces the whole object, so a component that reads one or two
 * settings re-rendered on every push of any setting (dozens of consumers are mounted,
 * some per open agent). Pass `keys` to subscribe to just those settings: the picked object
 * is structurally shared, so a push that leaves them unchanged does not render the caller.
 */
export function useDaemonConfig(serverId: string | null): UseDaemonConfigResult;
export function useDaemonConfig<K extends keyof MutableDaemonConfig>(
  serverId: string | null,
  keys: readonly K[],
): UseDaemonConfigResult<Pick<MutableDaemonConfig, K>>;
export function useDaemonConfig(
  serverId: string | null,
  keys?: readonly (keyof MutableDaemonConfig)[],
): UseDaemonConfigResult<Partial<MutableDaemonConfig>> {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const client = useHostRuntimeClient(serverId ?? "");
  const isConnected = useHostRuntimeIsConnected(serverId ?? "");
  const queryKey = useMemo(() => daemonConfigQueryKey(serverId), [serverId]);

  const keyList = keys?.join("\0");
  const select = useMemo(
    () =>
      keys
        ? (config: MutableDaemonConfig) => {
            const picked: Partial<MutableDaemonConfig> = {};
            for (const key of keys) (picked as Record<string, unknown>)[key] = config[key];
            return picked;
          }
        : (config: MutableDaemonConfig): Partial<MutableDaemonConfig> => config,
    // The key list's content, not its array identity, defines the projection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [keyList],
  );
  const configQuery = useReplicaQuery({
    queryKey,
    select,
    enabled: Boolean(serverId && client && isConnected),
    pushEvent: "status:daemon_config_changed",
    queryFn: async () => {
      if (!client) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      const result = await client.getDaemonConfig();
      return result.config;
    },
  });

  const patchConfig = useCallback(
    async (patch: MutableDaemonConfigPatch) => {
      if (!client) {
        return undefined;
      }
      const result = await client.patchDaemonConfig(patch);
      queryClient.setQueryData(queryKey, result.config);
      return result.config;
    },
    [client, queryClient, queryKey],
  );

  return {
    config: configQuery.data ?? null,
    isLoading: configQuery.isLoading,
    patchConfig,
  };
}
