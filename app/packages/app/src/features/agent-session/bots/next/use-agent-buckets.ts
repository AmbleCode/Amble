// What each loaded agent is doing, by the rule agent chats use (`deriveSidebarStateBucket`).
import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useSessionStore } from "@/stores/session-store";
import { findSubagentWaiting, indexChildAgents } from "@/subagents/waiting";
import { deriveSidebarStateBucket, type SidebarStateBucket } from "@/utils/sidebar-agent-state";
import type { DotChat } from "../model";

/** The bucket of a chat's agent, or null while it has no agent with anything to report. */
export function useChatBuckets(): (chat: DotChat) => SidebarStateBucket | null {
  const entries = useSessionStore(
    useShallow((state) =>
      Object.entries(state.sessions).flatMap(([serverId, session]) => {
        const childrenByParent = indexChildAgents(session.agents);
        return [...session.agents.values()].flatMap((agent) => {
          const waitingBelow = findSubagentWaiting(agent, childrenByParent);
          if (waitingBelow) return [`${serverId}:${agent.id}=needs_input`];
          const bucket = deriveSidebarStateBucket({
            status: agent.status,
            pendingPermissionCount: agent.pendingPermissions.length,
            requiresAttention: agent.requiresAttention,
            attentionReason: agent.attentionReason,
            backgroundWork: agent.backgroundWork,
          });
          return bucket === "done" ? [] : [`${serverId}:${agent.id}=${bucket}`];
        });
      }),
    ),
  );
  return useMemo(() => {
    const buckets = new Map(
      entries.map((entry) => {
        const split = entry.lastIndexOf("=");
        return [entry.slice(0, split), entry.slice(split + 1) as SidebarStateBucket];
      }),
    );
    return (chat) =>
      chat.serverId && chat.agentId
        ? (buckets.get(`${chat.serverId}:${chat.agentId}`) ?? null)
        : null;
  }, [entries]);
}
