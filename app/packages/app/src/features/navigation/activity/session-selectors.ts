import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";
import type { TodoEntry } from "@/types/stream";
import {
  buildActivityItems,
  collectActivityCounts,
  type ActivityCounts,
  type ActivityHostInput,
  type ActivityItem,
} from "./model";

export interface ActivitySessionSlice {
  agents: ReadonlyMap<string, Agent>;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>;
  agentTasks: ReadonlyMap<string, TodoEntry[]>;
}

export type ActivitySessions = Record<string, ActivitySessionSlice | undefined>;

export function selectActivityHosts(sessions: ActivitySessions): ActivityHostInput[] {
  const hosts: ActivityHostInput[] = [];
  for (const [serverId, session] of Object.entries(sessions)) {
    if (!session) continue;
    hosts.push({
      serverId,
      agents: session.agents,
      workspaces: session.workspaces,
      tasks: session.agentTasks,
    });
  }
  return hosts;
}

export function selectActivityItems(sessions: ActivitySessions): ActivityItem[] {
  return buildActivityItems(selectActivityHosts(sessions));
}

/** Pure count selector for non-React callers such as a future Library integration. */
export function selectActivityCounts(sessions: ActivitySessions): ActivityCounts {
  return collectActivityCounts(selectActivityItems(sessions));
}

export function createActivitySessionsSelector(): (state: {
  sessions: ActivitySessions;
}) => ActivitySessions {
  let previous: ActivitySessions | undefined;
  let previousServerIds: string[] = [];

  return ({ sessions }) => {
    const serverIds = Object.keys(sessions);
    const cached = previous;
    if (
      cached &&
      serverIds.length === previousServerIds.length &&
      serverIds.every((serverId, index) => {
        if (serverId !== previousServerIds[index]) return false;
        const current = sessions[serverId];
        const prior = cached[serverId];
        return (
          current?.agents === prior?.agents &&
          current?.workspaces === prior?.workspaces &&
          current?.agentTasks === prior?.agentTasks
        );
      })
    ) {
      return cached;
    }

    // Session objects also change on timeline ticks. Activity owns only these
    // immutable directory maps; runtime availability keeps its existing owner.
    previousServerIds = serverIds;
    previous = Object.fromEntries(
      serverIds.map((serverId) => {
        const session = sessions[serverId];
        return [
          serverId,
          session
            ? {
                agents: session.agents,
                workspaces: session.workspaces,
                agentTasks: session.agentTasks,
              }
            : undefined,
        ];
      }),
    );
    return previous;
  };
}
