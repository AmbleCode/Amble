import { useMemo } from "react";
import { useReplicaQuery } from "@/data/query";
import { workspaceTerminalsPushRoute } from "@/data/push-router";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import { buildTerminalsQueryKey } from "@/screens/workspace/terminals/state";
import { pickBotTerminal, type BotTerminalList } from "./computer-terminal-model";

/**
 * The Bot's terminal, from the terminal list the app already keeps for a workspace: the same query key
 * and `terminals_changed` push as the workspace's own Terminal tabs, so a terminal the Bot opens
 * appears at once and nothing new is polled or stored. The Bot's hidden workspace is the scope.
 */
export function useBotTerminal(input: {
  serverId: string;
  workspaceId: string | null;
  enabled: boolean;
  /** Prefer this terminal when the workspace still lists it; else the newest Bot terminal. */
  preferredTerminalId?: string | null;
}): {
  list: BotTerminalList;
  terminalId: string | null;
  workspaceDirectory: string | null;
  retry(): void;
} {
  const { serverId, workspaceId } = input;
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const workspaceDirectory = useWorkspaceDirectory(serverId, workspaceId);
  const enabled =
    input.enabled && Boolean(client && connected && workspaceDirectory && workspaceId);
  const query = useReplicaQuery({
    queryKey: buildTerminalsQueryKey(serverId, workspaceDirectory, workspaceId),
    enabled,
    pushEvent: "terminals_changed",
    meta: workspaceTerminalsPushRoute({
      enabled,
      serverId,
      cwd: workspaceDirectory ?? "",
      ...(workspaceId ? { workspaceId } : {}),
    }),
    queryFn: async () => {
      if (!client || !workspaceDirectory) throw new Error("BOT_COMPUTER_TERMINAL_UNAVAILABLE");
      return await client.listTerminals(
        workspaceDirectory,
        undefined,
        workspaceId ? { workspaceId } : {},
      );
    },
  });
  const terminalId = useMemo(() => {
    const terminals = query.data?.terminals ?? [];
    const preferred = input.preferredTerminalId;
    if (preferred && terminals.some((terminal) => terminal.id === preferred && !terminal.isScript))
      return preferred;
    return pickBotTerminal(terminals);
  }, [input.preferredTerminalId, query.data]);
  let list: BotTerminalList = "ready";
  if (query.data === undefined) list = query.isError ? "failed" : "loading";
  return { list, terminalId, workspaceDirectory, retry: () => void query.refetch() };
}
