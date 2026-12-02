import { useCallback, useEffect, useRef, useState } from "react";
import type { FoundCliTool } from "@getpaseo/protocol/connected-cli-agents";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

interface Lookup {
  serverId: string;
  status: "idle" | "pending" | "complete" | "failed";
  tools: FoundCliTool[];
}
export function useCliToolLookup(serverId: string, enabled: boolean) {
  const client = useHostRuntimeClient(serverId);
  const [state, setState] = useState<Lookup>({ serverId, status: "idle", tools: [] });
  const sequence = useRef(0);
  const scope = useRef({ serverId, client, enabled });
  scope.current = { serverId, client, enabled };
  useEffect(() => {
    const generation = sequence;
    sequence.current++;
    setState({ serverId, status: "idle", tools: [] });
    return () => {
      generation.current++;
    };
  }, [serverId, client, enabled]);
  const find = useCallback(
    async (command?: string) => {
      if (!enabled || !client) return;
      const request = ++sequence.current;
      const current = () =>
        sequence.current === request &&
        scope.current.serverId === serverId &&
        scope.current.client === client &&
        scope.current.enabled;
      setState((previous) => ({ ...previous, serverId, status: "pending" }));
      try {
        const tools = await client.findCliTools(command);
        if (current()) setState({ serverId, status: "complete", tools });
      } catch {
        if (current()) setState({ serverId, status: "failed", tools: [] });
      }
    },
    [client, enabled, serverId],
  );
  return {
    state:
      state.serverId === serverId && enabled
        ? state
        : { serverId, status: "idle" as const, tools: [] },
    find,
  };
}
