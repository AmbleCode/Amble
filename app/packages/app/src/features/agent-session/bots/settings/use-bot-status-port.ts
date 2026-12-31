// What this app can already answer for a Bot's Status card: its notification level, kept as chat
// mutes on this device, and counts of the Bot's chats as their agents report them. Pausing one Bot
// needs the computer to hold the Bot's routines, goals and hand-offs, which none does yet, so no
// pause port is made here.
import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/shallow";
import { useNotificationPreferences } from "@/features/navigation/notifications/preferences";
import { useSessionStore } from "@/stores/session-store";
import type { Dot, DotChat } from "../model";
import type { BotNotifyLevel, BotSettingsHostPort } from "./bot-settings-host";

type SentChat = DotChat & { serverId: string; agentId: string };

const LEVELS: readonly BotNotifyLevel[] = ["all", "none"];

function sentChats(chats: readonly DotChat[], botId: string): SentChat[] {
  return chats.filter(
    (chat): chat is SentChat => chat.dotId === botId && Boolean(chat.serverId && chat.agentId),
  );
}

/**
 * Mutes the chats a muted Bot has started since it was muted. Older ones were muted then, so one the
 * person has since turned back on stays on.
 */
export function useKeepMutedBotsQuiet(chats: readonly DotChat[]): void {
  const mutedBots = useNotificationPreferences((state) => state.mutedBots);
  useEffect(() => {
    const { agentMutes, muteAgent } = useNotificationPreferences.getState();
    for (const [botId, since] of Object.entries(mutedBots)) {
      for (const chat of sentChats(chats, botId)) {
        if (chat.createdAt >= since && agentMutes[chat.serverId]?.[chat.agentId] !== null) {
          muteAgent(chat.serverId, chat.agentId, null);
        }
      }
    }
  }, [chats, mutedBots]);
}

export function useBotStatusPort({
  dot,
  chats,
  serverId,
  openActivity,
}: {
  dot: Pick<Dot, "id">;
  chats: readonly DotChat[];
  /** The Bot's computer, for a Bot with no chat yet. */
  serverId: string | null;
  openActivity(): void;
}): BotSettingsHostPort {
  const { t } = useTranslation();
  const own = useMemo(() => sentChats(chats, dot.id), [chats, dot.id]);
  // Every computer this Bot talks on has to honour chat mutes, or "Nothing" would not be true.
  const canMute = useSessionStore((state) => {
    const servers = own.length ? own.map((chat) => chat.serverId) : serverId ? [serverId] : [];
    return (
      servers.length > 0 &&
      servers.every(
        (id) => state.sessions[id]?.serverInfo?.features?.agentNotificationPreferences === true,
      )
    );
  });
  const counts = useSessionStore(
    useShallow((state) => {
      let running = 0;
      let needsInput = 0;
      let finished = 0;
      for (const chat of own) {
        const agent = state.sessions[chat.serverId]?.agents.get(chat.agentId);
        if (!agent || agent.status === "initializing") continue;
        if (agent.pendingPermissions.length > 0) needsInput += 1;
        else if (agent.status === "running") running += 1;
        else finished += 1;
      }
      return { running, needsInput, finished };
    }),
  );
  const muted = useNotificationPreferences((state) => dot.id in state.mutedBots);
  const setLevel = useCallback(
    (level: BotNotifyLevel) => {
      const preferences = useNotificationPreferences.getState();
      preferences.setBotMuted(dot.id, level === "none");
      for (const chat of own) {
        if (level === "none") preferences.muteAgent(chat.serverId, chat.agentId, null);
        else preferences.resumeAgent(chat.serverId, chat.agentId);
      }
    },
    [dot.id, own],
  );
  return useMemo(
    () => ({
      ...(canMute
        ? {
            notifications: {
              level: muted ? "none" : "all",
              levels: LEVELS,
              hint: t("For this Bot's chats on this device. Sidebar badges always show."),
              pending: false,
              failure: null,
              setLevel,
            },
          }
        : {}),
      activity: { ...counts, queued: 0, open: openActivity },
    }),
    [canMute, counts, muted, openActivity, setLevel, t],
  );
}
