import { useMemo } from "react";
import { useShallow } from "zustand/shallow";
import { useSessionStore } from "@/stores/session-store";
import type { CarPlayChatInput } from "./model";

/**
 * Chats ordered by when their agent was last active (to the minute, so a working agent does not
 * reorder the car's list on every event), each marked as running or waiting for the person.
 */
export function useCarChatActivity<Chat extends CarPlayChatInput>(chats: Chat[]): Chat[] {
  const rows = useSessionStore(
    useShallow((state) =>
      chats.map((chat) => {
        const agent = state.sessions[chat.serverId]?.agents.get(chat.agentId);
        const active = agent?.lastActivityAt.getTime() ?? 0;
        const minute = Math.floor(Math.max(active, chat.updatedAt) / 60_000) * 60_000;
        const needsYou = (agent?.pendingPermissions.length ?? 0) > 0;
        return `${minute}|${agent?.status === "running" ? 1 : 0}|${needsYou ? 1 : 0}`;
      }),
    ),
  );
  return useMemo(
    () =>
      chats.map((chat, index) => {
        const [minute, running, needsYou] = (rows[index] ?? "").split("|");
        return {
          ...chat,
          updatedAt: Number(minute) || chat.updatedAt,
          running: running === "1",
          needsYou: needsYou === "1",
        };
      }),
    [chats, rows],
  );
}
