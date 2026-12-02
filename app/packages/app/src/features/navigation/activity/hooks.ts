import { useEffect, useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore, useHosts } from "@/runtime/host-runtime";
import type { ActivityCounts, ActivityItem } from "./model";
import {
  createActivitySessionsSelector,
  selectActivityCounts,
  selectActivityItems,
} from "./session-selectors";

export {
  selectActivityCounts,
  selectActivityHosts,
  selectActivityItems,
  type ActivitySessionSlice,
  type ActivitySessions,
} from "./session-selectors";

/**
 * The Activity feature's data hooks. Mounting Activity or reading the count does not acknowledge
 * anything: it only reads the same agent directory the sidebar and permission prompts use. Opening
 * an agent runs its existing attention-clear lifecycle from the row, not from here.
 */
export function useActivityItems(): ActivityItem[] {
  const selectSessions = useMemo(createActivitySessionsSelector, []);
  const sessions = useSessionStore(selectSessions);
  const hosts = useHosts();
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const runtime = getHostRuntimeStore();
  // Workspace summaries can hydrate before the agent directory. Keep the same directory
  // demand as History while Activity is mounted so its working list can resolve each agent.
  useEffect(() => {
    const releases = serverIds.map((serverId) => runtime.acquireDirectoryDemand(serverId));
    return () => releases.forEach((release) => release());
  }, [runtime, serverIds]);
  return useMemo(() => selectActivityItems(sessions), [sessions]);
}

export function useActivityCounts(): ActivityCounts {
  const selectSessions = useMemo(createActivitySessionsSelector, []);
  const sessions = useSessionStore(selectSessions);
  return useMemo(() => selectActivityCounts(sessions), [sessions]);
}
