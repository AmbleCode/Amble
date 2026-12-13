import { randomUUID } from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMemo, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { createResetController } from "./reset-model";
import { requireUsageClient, refreshAfterUsageReset, usageResetQueryKey } from "./queries";

type Controller = ReturnType<typeof createResetController>;
const controllers = new WeakMap<QueryClient, Map<string, Controller>>();

function getController(queryClient: QueryClient, serverId: string, reportId: string) {
  let cache = controllers.get(queryClient);
  if (!cache) {
    cache = new Map();
    controllers.set(queryClient, cache);
  }
  const key = JSON.stringify([serverId, reportId]);
  let controller = cache.get(key);
  if (!controller) {
    const storageKey = `usage-reset-attempt:${key}`;
    controller = createResetController({
      load: async () => {
        const saved = await AsyncStorage.getItem(storageKey);
        if (
          saved &&
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(saved)
        )
          throw new Error("Invalid saved reset attempt");
        return saved;
      },
      save: (attempt) =>
        attempt ? AsyncStorage.setItem(storageKey, attempt) : AsyncStorage.removeItem(storageKey),
      createKey: randomUUID,
      consume: async (idempotencyKey) =>
        (await requireUsageClient(serverId).consumeUsageReset({ reportId, idempotencyKey }))
          .outcome,
      refresh: async () => {
        const results = await Promise.allSettled([
          refreshAfterUsageReset(queryClient, serverId, reportId),
          queryClient
            .cancelQueries({ queryKey: usageResetQueryKey(serverId, reportId) })
            .then(async () => {
              const result = await requireUsageClient(serverId).readUsageReset({ reportId });
              return queryClient.setQueryData(
                usageResetQueryKey(serverId, reportId),
                result.availability,
              );
            }),
        ]);
        if (results.some((result) => result.status === "rejected"))
          throw new Error("Usage refresh failed");
      },
    });
    cache.set(key, controller);
  }
  return controller;
}

export function useUsageReset(serverId: string, reportId: string) {
  const queryClient = useQueryClient();
  const controller = useMemo(
    () => getController(queryClient, serverId, reportId),
    [queryClient, serverId, reportId],
  );
  const operation = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.usageResets === true,
  );
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const hosts = useHosts();
  const enabled = connected && supported && canManage;
  const query = useFetchQuery({
    queryKey: usageResetQueryKey(serverId, reportId),
    queryFn: async () =>
      (await requireUsageClient(serverId).readUsageReset({ reportId })).availability,
    enabled,
    staleTimeMs: 60_000,
    dataShape: "value",
    retry: false,
  });
  return {
    visible: supported && canManage,
    enabled,
    hostLabel: hosts.find((host) => host.serverId === serverId)?.label ?? "this computer",
    availability: query.data,
    loading: query.isFetching,
    checkFailed: Boolean(query.error),
    operation,
    execute: controller.execute,
    recover: controller.recover,
    check: () => {
      void query.refetch();
    },
  };
}
