import { useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { buildLiveWireRows } from "./model";

/** Include idle workers' projects, which are intentionally absent from the attention list. */
export function useLiveWireProjectOptions(serverIds: readonly string[], serverId: string | null) {
  const sessions = useSessionStore((state) => state.sessions);
  return useMemo(() => {
    const options = new Map<string, { key: string; label: string }>();
    for (const row of buildLiveWireRows(sessions, { serverIds, serverId, projectKey: null })) {
      const key = `${row.serverId}\u0000${row.projectId}`;
      options.set(key, { key, label: row.projectName });
    }
    return [...options.values()];
  }, [sessions, serverIds, serverId]);
}
