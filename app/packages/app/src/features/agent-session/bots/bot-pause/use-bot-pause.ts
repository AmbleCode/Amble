import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DotChat } from "../model";
import { useBotResetPort } from "../settings/use-bot-reset-port";
import type { BotNotifyLevel, BotSettingsHostPort } from "../settings/bot-settings-host";
import { useBotNotifyStore } from "./notify-store";
import { useBotPauseStore } from "./store";

/** The computers that hold this Bot: its own, and each one with a chat of it. */
export function botServerIds(
  dotId: string,
  chats: readonly DotChat[],
  own: string | null,
): string[] {
  const ids = chats.flatMap((chat) =>
    chat.dotId === dotId && chat.serverId ? [chat.serverId] : [],
  );
  return [...new Set(own ? [own, ...ids] : ids)];
}

/** The clock time a timed pause ends, as this device writes it. */
function endText(at: number): string {
  return new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export type BotPauseLength = "hour" | "today";

/** When a pause of that length ends: an hour from `now`, or this device's next midnight. */
export function pauseEnd(length: BotPauseLength, now: Date): number {
  if (length === "hour") return now.getTime() + 60 * 60_000;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
}

export function useBotPause(dotId: string, chats: readonly DotChat[], own: string | null) {
  const { t } = useTranslation();
  const key = JSON.stringify(botServerIds(dotId, chats, own));
  const serverIds = useMemo(() => JSON.parse(key) as string[], [key]);
  const load = useBotPauseStore((state) => state.load);
  const change = useBotPauseStore((state) => state.setPaused);
  // Counted up when a timed pause reaches its end, so the pane stops saying paused.
  const [ended, setEnded] = useState(0);
  const listed = useBotPauseStore((state) =>
    serverIds.some((id) => state.paused[id]?.includes(dotId)),
  );
  // The latest end among the computers holding the Bot; null when any holds it with no end.
  const until = useBotPauseStore((state) => {
    let latest: number | null = null;
    for (const id of serverIds) {
      if (!state.paused[id]?.includes(dotId)) continue;
      const at = state.until[id]?.[dotId];
      if (at === undefined) return null;
      latest = Math.max(latest ?? 0, at);
    }
    return latest;
  });
  // Every computer must take an end time, or one of them would stay paused.
  const timed = useBotPauseStore(
    (state) => serverIds.length > 0 && serverIds.every((id) => state.until[id] !== undefined),
  );
  const paused = listed && (until === null || until > Date.now());
  const pending = useBotPauseStore((state) => state.pending[dotId] === true);
  const failed = useBotPauseStore((state) => state.failed[dotId] === true);
  useEffect(() => {
    for (const id of serverIds) void load(id);
  }, [serverIds, load, ended]);
  useEffect(() => {
    if (!paused || until === null) return;
    const timer = setTimeout(() => setEnded((count) => count + 1), until - Date.now());
    return () => clearTimeout(timer);
  }, [paused, until]);
  const setPaused = useCallback(
    (next: boolean) => {
      void change(dotId, serverIds, next);
    },
    [change, dotId, serverIds],
  );
  const pauseFor = useCallback(
    (length: BotPauseLength) => {
      void change(dotId, serverIds, true, pauseEnd(length, new Date()));
    },
    [change, dotId, serverIds],
  );
  const ends = paused && until !== null ? endText(until) : null;
  // A pause to the next midnight reads as the rest of today, not as "12:00 AM".
  const restOfDay = paused && until !== null && new Date(until).setHours(0, 0, 0, 0) === until;
  return useMemo(
    () => ({
      paused,
      pending,
      failure: failed ? t("botsPause.failed") : null,
      setPaused,
      ...(timed ? { pauseFor, ends, restOfDay } : {}),
    }),
    [paused, pending, failed, setPaused, timed, pauseFor, ends, restOfDay, t],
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
  const reset = useBotResetPort(dotId, botServerIds(dotId, chats, serverId));
  return useMemo(
    () => ({ pause, notifications, reset, ...given }),
    [pause, notifications, reset, given],
  );
}
