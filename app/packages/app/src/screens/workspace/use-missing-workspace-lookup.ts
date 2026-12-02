import { useCallback, useEffect, useRef, useState } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { shouldSuppressWorkspaceForLocalArchive } from "@/contexts/session-workspace-upserts";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { lookupWorkspaceById } from "@/screens/workspace/workspace-lookup";

export type MissingWorkspaceLookupState = "idle" | "loading" | "settled";

/**
 * While a route's workspace is absent from the directory, fetches it by id once
 * before the route shows "Workspace unavailable". A found workspace is seeded into
 * the directory; a missing one (or a failed lookup) settles so the page can offer
 * Open Projects and Retry. `retry` repeats the lookup, then refreshes the directory.
 */
export function useMissingWorkspaceLookup(input: {
  serverId: string;
  workspaceId: string;
  client: Pick<DaemonClient, "fetchWorkspaces"> | null;
  enabled: boolean;
}): { state: MissingWorkspaceLookupState; retry: () => void } {
  const { serverId, workspaceId, client, enabled } = input;
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const generation = useRef(0);
  const key = `${serverId}:${workspaceId}`;

  const run = useCallback(
    async (isCurrent: () => boolean): Promise<void> => {
      if (!client) return;
      const result = await lookupWorkspaceById(client, workspaceId);
      if (!isCurrent()) return;
      if (
        result.kind === "found" &&
        !shouldSuppressWorkspaceForLocalArchive({ serverId, workspace: result.workspace })
      ) {
        getHostRuntimeStore().acceptWorkspaceSnapshots(serverId, [result.workspace]);
      }
    },
    [client, serverId, workspaceId],
  );

  useEffect(() => {
    if (!enabled || !client || settledKey === key) return;
    const current = ++generation.current;
    void (async () => {
      await run(() => generation.current === current);
      if (generation.current === current) setSettledKey(key);
    })();
    return () => {
      generation.current += 1;
    };
  }, [client, enabled, key, run, settledKey]);

  const retry = useCallback(() => {
    const current = ++generation.current;
    setRetrying(true);
    void (async () => {
      await run(() => generation.current === current);
      if (generation.current !== current) return;
      await getHostRuntimeStore().refreshDirectories(serverId);
      if (generation.current !== current) return;
      setRetrying(false);
      setSettledKey(key);
    })();
  }, [key, run, serverId]);

  if (!enabled) return { state: "idle", retry };
  return { state: retrying || settledKey !== key ? "loading" : "settled", retry };
}
