// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useEffect, useMemo, useRef } from "react";
import { useFetchQuery } from "@/data/query";
import { hostDisplayName } from "@/hosts/host-display-name";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import {
  fetchAggregatedSchedules,
  schedulesQueryKey,
  type AggregateLoadState,
  type AggregatedSchedule,
  type ScheduleHostWarning,
  type ScheduleHostInput,
} from "@/schedules/aggregated-schedules";

export type {
  AggregateLoadState,
  AggregatedSchedule,
  ScheduleHostWarning,
} from "@/schedules/aggregated-schedules";

export { schedulesQueryKey } from "@/schedules/aggregated-schedules";

export interface UseSchedulesResult {
  loadState: AggregateLoadState<AggregatedSchedule>;
  hostWarnings: ScheduleHostWarning[];
  isError: boolean;
  error: Error | null;
  refetch: () => void;
  isRefetching: boolean;
}

/** Every host's schedules, read again each time a screen opens. */
export function useSchedules(): UseSchedulesResult {
  return useScheduleList(useHosts(), { staleTimeMs: 5_000, refetchOnMount: "always" });
}

/**
 * One host's schedules, for a view beside each open agent. Heartbeat sync invalidates the list when
 * the host reports a change, so opening another agent reads the cache.
 */
export function useHostSchedules(serverId: string): UseSchedulesResult {
  const hosts = useHosts();
  const host = useMemo(
    () => hosts.filter((entry) => entry.serverId === serverId),
    [hosts, serverId],
  );
  return useScheduleList(host, { staleTimeMs: 60_000, refetchOnMount: true });
}

function useScheduleList(
  hosts: ReturnType<typeof useHosts>,
  freshness: { staleTimeMs: number; refetchOnMount: true | "always" },
): UseSchedulesResult {
  const runtime = getHostRuntimeStore();
  const hostInputs = useMemo<ScheduleHostInput[]>(
    () => hosts.map((host) => ({ serverId: host.serverId, serverName: hostDisplayName(host) })),
    [hosts],
  );
  const serverIds = useMemo(() => hostInputs.map((host) => host.serverId), [hostInputs]);
  const connectionStatuses = useHostRuntimeConnectionStatuses(serverIds);
  // Connection state stays out of the cache key, so the last list stays up while a computer is away.
  const onlineKey = useMemo(
    () =>
      serverIds.filter((serverId) => connectionStatuses.get(serverId) === "online").join("|"),
    [connectionStatuses, serverIds],
  );

  const query = useFetchQuery({
    queryKey: schedulesQueryKey(serverIds),
    queryFn: () => fetchAggregatedSchedules({ hosts: hostInputs, runtime }),
    dataShape: "list",
    ...freshness,
  });

  // Read again when a computer comes online, or when a saved "connecting" answer is out of date.
  const { refetch } = query;
  const isWaiting = query.data?.status === "connecting";
  const seenOnline = useRef(onlineKey);
  useEffect(() => {
    const before = new Set(seenOnline.current.split("|"));
    seenOnline.current = onlineKey;
    const online = onlineKey ? onlineKey.split("|") : [];
    if (online.some((serverId) => isWaiting || !before.has(serverId))) void refetch();
  }, [onlineKey, isWaiting, refetch]);

  let loadState: AggregateLoadState<AggregatedSchedule>;
  if (query.data?.status === "connecting") {
    loadState = { status: "connecting" };
  } else if (query.data?.status === "loaded") {
    loadState = { status: "loaded", data: query.data.data };
  } else {
    loadState = { status: "loading" };
  }

  return {
    loadState,
    hostWarnings: query.data?.status === "loaded" ? query.data.hostWarnings : [],
    isError: query.isError,
    error: query.error,
    refetch: () => {
      void query.refetch();
    },
    isRefetching: query.isRefetching,
  };
}
