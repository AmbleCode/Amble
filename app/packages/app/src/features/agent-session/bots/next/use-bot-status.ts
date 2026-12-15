// The facts behind a Bot's status line, read once for the Bot rows and the chat header so the two
// never disagree: the host's Needs you, the loaded agents' running turns, and their unread marks.
import { useCallback, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { useFetchQuery } from "@/data/query";
import { useSessionStore } from "@/stores/session-store";
import { useBotsStrings } from "../kit/strings";
import type { DotChat } from "../model";
import { loadAttention } from "../seams/api/attention";
import { KINDS } from "../seams/live";
import {
  botStatusOf,
  unseenRunOf,
  type BotRun,
  type BotStatus,
  type BotWaiting,
  type RunFlags,
} from "./bot-status";

type Sessions = ReturnType<typeof useSessionStore.getState>["sessions"];

const agentKey = (chat: DotChat) =>
  chat.serverId && chat.agentId ? `${chat.serverId}:${chat.agentId}` : null;

/** The loaded agent behind a chat, on whichever computer it runs. */
function agentOf(sessions: Sessions, chat: DotChat) {
  const session = sessions[chat.serverId ?? ""];
  const agentId = chat.agentId ?? "";
  return session?.agents.get(agentId) ?? session?.agentDetails?.get(agentId);
}

/** The unseen run a press on this Bot should show, read at the moment of the press. */
export function unseenRunNow(botId: string, chats: readonly DotChat[]): BotRun | null {
  const { sessions } = useSessionStore.getState();
  return unseenRunOf(botId, chats, (chat) => agentOf(sessions, chat));
}

/** The agents with a turn running right now, as `serverId:agentId`, from every loaded host. */
function useRunningAgents(): ReadonlySet<string> {
  const running = useSessionStore(
    useShallow((state) =>
      Object.entries(state.sessions).flatMap(([serverId, session]) =>
        [...session.agents.values()]
          .filter((agent) => agent.status === "running")
          .map((agent) => `${serverId}:${agent.id}`),
      ),
    ),
  );
  return useMemo(() => new Set(running), [running]);
}

/** The unread marks of the Bots' chats, held stable until one of them changes. */
function useUnreadMarks(chats: readonly DotChat[]): ReadonlyMap<string, RunFlags> {
  const marks = useSessionStore(
    useShallow((state) =>
      chats.flatMap((chat) => {
        const key = agentKey(chat);
        if (!key) return [];
        const agent = agentOf(state.sessions, chat);
        if (!agent?.requiresAttention || agent.archivedAt) return [];
        const at = agent.attentionTimestamp?.getTime() ?? 0;
        return [`${key}\u0000${agent.attentionReason ?? ""}\u0000${at}`];
      }),
    ),
  );
  return useMemo(
    () =>
      new Map(
        marks.map((mark) => {
          const [key, reason, at] = mark.split("\u0000");
          const flags: RunFlags = {
            requiresAttention: true,
            attentionReason: reason as RunFlags["attentionReason"],
            attentionTimestamp: new Date(Number(at)),
          };
          return [key!, flags];
        }),
      ),
    [marks],
  );
}

/** What waits on the person, per Bot, from the host's Needs you. */
function useWaiting(enabled: boolean): ReadonlyMap<string, BotWaiting> {
  const { data } = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    queryKey: [...KINDS.needsYou, "by-bot"],
    queryFn: loadAttention,
    enabled,
  });
  return useMemo(
    () =>
      new Map(
        (enabled ? (data ?? []) : []).map((row) => [
          row.botId,
          { approvals: row.approvals.length, questions: row.questions.length },
        ]),
      ),
    [data, enabled],
  );
}

/**
 * Each Bot's status line and dot. While the computer's first list has not arrived (`loading`),
 * nothing claims that a Bot waits, finished or failed from what was kept from before.
 */
export function useBotStatuses(
  chats: readonly DotChat[],
  { hostId, loading }: { hostId: string | null; loading: boolean },
): (botId: string, name: string) => BotStatus {
  const { t } = useBotsStrings();
  const running = useRunningAgents();
  const marks = useUnreadMarks(chats);
  const waiting = useWaiting(Boolean(hostId) && !loading);
  return useCallback(
    (botId: string, name: string) =>
      botStatusOf({
        botId,
        name,
        waiting: waiting.get(botId),
        chats,
        running: (chat) => running.has(agentKey(chat) ?? ""),
        unseen: loading ? null : unseenRunOf(botId, chats, (c) => marks.get(agentKey(c) ?? "")),
        t,
      }),
    [chats, loading, marks, running, t, waiting],
  );
}
