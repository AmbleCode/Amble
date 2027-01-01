import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchQuery } from "@/data/query";
import type { McpOauthState } from "@getpaseo/protocol/mcp-registry";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { usePanelVisible } from "@/components/settings/panel-visibility";

export interface McpOauthRow {
  state: McpOauthState;
  errorCode?: string;
}

export interface UseMcpOauthResult {
  /** False when the host cannot sign in to remote MCP servers; show no sign-in controls. */
  supported: boolean;
  states: Readonly<Record<string, McpOauthRow>>;
  /** `allowPrivateAddress` only after the owner accepted that warning. */
  signIn(name: string, consent?: { allowPrivateAddress: true }): Promise<McpOauthRow | undefined>;
  signOut(name: string): Promise<void>;
}

const POLL_MS = 2000;

/**
 * Sign-in state of remote MCP servers (ADR-0150). The host opens the browser on the
 * computer itself; this only starts it, polls while it is pending, and signs out.
 */
export function useMcpOauth(serverId: string, options: { canManage: boolean }): UseMcpOauthResult {
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "mcpOauth");
  const panelActive = usePanelVisible();
  const queryClient = useQueryClient();
  const queryKey = ["mcp-oauth", serverId] as const;

  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: 0,
    queryKey,
    enabled: supported && isConnected && options.canManage && panelActive,
    queryFn: async () => {
      if (!client) throw new Error("NO_CLIENT");
      const response = await client.listMcpRegistry();
      const states: Record<string, McpOauthRow> = {};
      for (const [name, state] of Object.entries(response.oauth ?? {})) states[name] = { state };
      return states;
    },
    refetchInterval: (current) =>
      Object.values(current.state.data ?? {}).some((row) => row.state === "pending")
        ? POLL_MS
        : false,
  });

  const run = useCallback(
    async (
      action: "start" | "disconnect",
      name: string,
      consent?: { allowPrivateAddress: true },
    ) => {
      if (!client) return;
      let row: McpOauthRow;
      try {
        const response = await client.manageMcpOauth({ action, name, ...consent });
        row = {
          state: response.state,
          ...(response.errorCode ? { errorCode: response.errorCode } : {}),
        };
      } catch {
        row = { state: "failed", errorCode: "MCP_OAUTH_UNAVAILABLE" };
      }
      queryClient.setQueryData<Record<string, McpOauthRow>>(queryKey, (previous) => ({
        ...previous,
        [name]: row,
      }));
      // The host is the authority; refetch once to settle any difference.
      void queryClient.invalidateQueries({ queryKey });
      return row;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- queryKey is derived from serverId
    [client, queryClient, serverId],
  );

  const signIn = useCallback(
    (name: string, consent?: { allowPrivateAddress: true }) => run("start", name, consent),
    [run],
  );
  const signOut = useCallback(
    async (name: string) => {
      await run("disconnect", name);
    },
    [run],
  );

  return { supported, states: query.data ?? {}, signIn, signOut };
}
