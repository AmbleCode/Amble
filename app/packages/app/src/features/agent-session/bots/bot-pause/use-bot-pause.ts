import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { DotChat } from "../model";
import type { BotNotifyLevel, BotSettingsHostPort } from "../settings/bot-settings-host";
import { useBotNotifyStore } from "./notify-store";
import { useBotPauseStore } from "./store";

/** The computers that hold this Bot: its own, and each one with a chat of it. */
function botServerIds(dotId: string, chats: readonly DotChat[], own: string | null): string[] {
  const ids = chats.flatMap((chat) =>
    chat.dotId === dotId && chat.serverId ? [chat.serverId] : [],
  );
  return [...new Set(own ? [own, ...ids] : ids)];
}

export function useBotPause(dotId: string, chats: readonly DotChat[], own: string | null) {
  const { t } = useTranslation();
  const key = JSON.stringify(botServerIds(dotId, chats, own));
  const serverIds = useMemo(() => JSON.parse(key) as string[], [key]);
  const load = useBotPauseStore((state) => state.load);
  const change = useBotPauseStore((state) => state.setPaused);
  const paused = useBotPauseStore((state) =>
    serverIds.some((id) => state.paused[id]?.includes(dotId)),
  );
  const pending = useBotPauseStore((state) => state.pending[dotId] === true);
  const failed = useBotPauseStore((state) => state.failed[dotId] === true);
  useEffect(() => {
    for (const id of serverIds) void load(id);
  }, [serverIds, load]);
  const setPaused = useCallback(
    (next: boolean) => {
      void change(dotId, serverIds, next);
    },
    [change, dotId, serverIds],
  );
  return useMemo(
    () => ({ paused, pending, failure: failed ? t("botsPause.failed") : null, setPaused }),
    [paused, pending, failed, setPaused, t],
  );
}

function useBotNotifications(dotId: string, chats: readonly DotChat[], own: string | null) {
  const { t } = useTranslation();
  const key = JSON.stringify(botServerIds(dotId, chats, own));
  const serverIds = useMemo(() => JSON.parse(key) as string[], [key]);
  const load = useBotNotifyStore((state) => state.load);
  const change = useBotNotifyStore((state) => state.setLevel);
  // The Bot's own computer speaks for it when several disagree.
  const level = useBotNotifyStore(
    (state) =>
      serverIds.flatMap((id) => state.levels[id] ?? []).find((row) => row.dotId === dotId)?.level ??
      "all",
  );
  const pending = useBotNotifyStore((state) => state.pending[dotId] === true);
  const failed = useBotNotifyStore((state) => state.failed[dotId] === true);
  useEffect(() => {
    for (const id of serverIds) void load(id);
  }, [serverIds, load]);
  const setLevel = useCallback(
    (next: BotNotifyLevel) => {
      void change(dotId, serverIds, next);
    },
    [change, dotId, serverIds],
  );
  return useMemo(
    () => ({ level, pending, failure: failed ? t("botsPause.failed") : null, setLevel }),
    [level, pending, failed, setLevel, t],
  );
}

/** The Bot page's host rows, with pause and notifications answered by this app. */
export function useBotSettingsHost(
  dotId: string,
  chats: readonly DotChat[],
  serverId: string | null,
  given: BotSettingsHostPort | undefined,
): BotSettingsHostPort {
  const pause = useBotPause(dotId, chats, serverId);
  const notifications = useBotNotifications(dotId, chats, serverId);
  return useMemo(() => ({ pause, notifications, ...given }), [pause, notifications, given]);
}
