import { useCallback, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { DotChat } from "../model";
import type { BotSettingsHostPort } from "../settings/bot-settings-host";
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

/** The Bot page's host rows, with pause answered by this app. */
export function useBotSettingsHost(
  dotId: string,
  chats: readonly DotChat[],
  serverId: string | null,
  given: BotSettingsHostPort | undefined,
): BotSettingsHostPort {
  const pause = useBotPause(dotId, chats, serverId);
  return useMemo(() => ({ pause, ...given }), [pause, given]);
}
