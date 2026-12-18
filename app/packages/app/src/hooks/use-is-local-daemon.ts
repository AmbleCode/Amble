// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { QueryObserver, queryOptions, useQuery } from "@tanstack/react-query";
import { getDesktopDaemonStatus, shouldUseDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { queryClient } from "@/data/query-client";

const DESKTOP_DAEMON_SERVER_ID_QUERY_KEY = ["desktop-daemon-server-id"] as const;

interface DesktopDaemonServerIdResult {
  serverId: string | null;
}

async function loadDesktopDaemonServerId(): Promise<DesktopDaemonServerIdResult> {
  const status = await getDesktopDaemonStatus();
  const serverId = status.serverId.trim();
  return {
    serverId: serverId.length > 0 ? serverId : null,
  };
}

function localDaemonServerIdQueryOptions() {
  const isDesktopApp = shouldUseDesktopDaemon();

  return queryOptions({
    queryKey: DESKTOP_DAEMON_SERVER_ID_QUERY_KEY,
    queryFn: loadDesktopDaemonServerId,
    enabled: isDesktopApp,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchInterval: (activeQuery) => (activeQuery.state.data?.serverId ? false : 1000),
    refetchOnMount: false,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

function useLocalDaemonServerIdQuery() {
  return useQuery(localDaemonServerIdQueryOptions());
}

export function observeLocalDaemonServerId() {
  const observer = new QueryObserver(queryClient, localDaemonServerIdQueryOptions());
  return {
    get: () => localDaemonServerIdState(observer.getCurrentResult()),
    subscribe: (listener: () => void) => observer.subscribe(listener),
  };
}

export function useLocalDaemonServerId(): string | null {
  const isDesktopApp = shouldUseDesktopDaemon();
  const query = useLocalDaemonServerIdQuery();

  if (!isDesktopApp) {
    return null;
  }

  return query.data?.serverId ?? null;
}

export function primeLocalDaemonServerId(serverId: string): void {
  const normalized = serverId.trim();
  if (!normalized) {
    return;
  }
  queryClient.setQueryData<DesktopDaemonServerIdResult>(DESKTOP_DAEMON_SERVER_ID_QUERY_KEY, {
    serverId: normalized,
  });
}

export type LocalDaemonServerIdState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "resolved"; serverId: string | null };

export function useLocalDaemonServerIdState(): LocalDaemonServerIdState {
  return localDaemonServerIdState(useLocalDaemonServerIdQuery());
}

function localDaemonServerIdState(
  query: ReturnType<typeof useLocalDaemonServerIdQuery>,
): LocalDaemonServerIdState {
  if (!shouldUseDesktopDaemon()) {
    return { status: "resolved", serverId: null };
  }
  if (query.isError) {
    return { status: "error" };
  }
  if (query.isSuccess) {
    return { status: "resolved", serverId: query.data.serverId };
  }
  return { status: "loading" };
}

export function useIsLocalDaemon(serverId: string): boolean {
  const normalizedServerId = serverId.trim();
  const localServerId = useLocalDaemonServerId();

  if (localServerId === null || normalizedServerId.length === 0) {
    return false;
  }

  return localServerId === normalizedServerId;
}
