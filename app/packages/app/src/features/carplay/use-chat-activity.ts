import { useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { applyStoredOrdering } from "@/hooks/sidebar-workspaces-view-model";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { useSessionStore } from "@/stores/session-store";
import type { CarPlayChatInput } from "./model";

/**
 * Chats ordered by when their agent was last active (to the minute, so a working agent does not
 * reorder the car's list on every event).
 */
export function useCarChatActivity<Chat extends CarPlayChatInput>(chats: Chat[]): Chat[] {
  const rows = useSessionStore(
    useShallow((state) =>
      chats.map((chat) => {
        const agent = state.sessions[chat.serverId]?.agents.get(chat.agentId);
        const active = agent?.lastActivityAt.getTime() ?? 0;
        const minute = Math.floor(Math.max(active, chat.updatedAt) / 60_000) * 60_000;
        return minute;
      }),
    ),
  );
  return useMemo(
    () => chats.map((chat, index) => ({ ...chat, updatedAt: rows[index] || chat.updatedAt })),
    [chats, rows],
  );
}

/** Uses the sidebar's workspace pin order, then tabs pinned within a workspace. */
export function useCarPinnedChatIds(
  chats: readonly (CarPlayChatInput & { workspaceId: string | null })[],
) {
  const sidebarOrder = useSidebarOrderStore((state) => state.pinnedWorkspaceOrder);
  const tabPins = useWorkspaceLayoutStore((state) => state.pinnedAgentIdsByWorkspace);
  const pinnedDates = useSessionStore(
    useShallow((state) =>
      chats.map((chat) =>
        chat.workspaceId
          ? (state.sessions[chat.serverId]?.workspaces.get(chat.workspaceId)?.pinnedAt ?? null)
          : null,
      ),
    ),
  );
  return useMemo(() => {
    const workspaces = new Map<string, { key: string; pinnedAt: string; chatIds: string[] }>();
    const chatsByAgentByWorkspace = new Map<string, Map<string, string>>();
    chats.forEach((chat, index) => {
      if (!chat.workspaceId || chat.archived) return;
      const key = chat.serverId + ":" + chat.workspaceId;
      const pinnedAt = pinnedDates[index] ?? null;
      if (pinnedAt) {
        const workspace = workspaces.get(key) ?? { key, pinnedAt, chatIds: [] };
        workspace.chatIds.push(chat.id);
        workspaces.set(key, workspace);
      }
      if (tabPins[key]?.has(chat.agentId)) {
        const agents = chatsByAgentByWorkspace.get(key) ?? new Map();
        agents.set(chat.agentId, chat.id);
        chatsByAgentByWorkspace.set(key, agents);
      }
    });
    const sidebarPins = applyStoredOrdering({
      items: [...workspaces.values()].sort((a, b) => b.pinnedAt.localeCompare(a.pinnedAt)),
      storedOrder: sidebarOrder,
      getKey: (workspace) => workspace.key,
    });
    const ids = new Set(sidebarPins.flatMap((workspace) => workspace.chatIds));
    for (const [key, agents] of chatsByAgentByWorkspace) {
      for (const agentId of tabPins[key] ?? []) {
        const chatId = agents.get(agentId);
        if (chatId) ids.add(chatId);
      }
    }
    return [...ids];
  }, [chats, pinnedDates, sidebarOrder, tabPins]);
}
