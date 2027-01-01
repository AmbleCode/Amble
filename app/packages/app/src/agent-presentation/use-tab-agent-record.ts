import { queryClient } from "@/data/query-client";
import { useFetchQuery } from "@/data/query";
import {
  getHostRuntimeStore,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
} from "@/runtime/host-runtime";

/**
 * The directory only lists active agents, so a tab can name one the client has never received.
 * Fetch that record here: the tab gets its title without being opened. True while asking.
 */
export function useTabAgentRecord(serverId: string, agentId: string, missing: boolean): boolean {
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const query = useFetchQuery(
    {
      queryKey: ["tab-agent-record", serverId, agentId],
      enabled: missing && isConnected && client !== null,
      dataShape: "value",
      staleTimeMs: 30_000,
      retry: false,
      queryFn: async () => {
        const result = await client!.fetchAgent({ agentId, timeout: 10_000 });
        if (result) getHostRuntimeStore().acceptFetchedAgent(serverId, result);
        return Boolean(result);
      },
    },
    queryClient,
  );
  return missing && query.isFetching;
}
