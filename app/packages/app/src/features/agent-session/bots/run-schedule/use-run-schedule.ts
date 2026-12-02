import { useCallback, useEffect, useState } from "react";
import type { SongRunSchedule } from "@getpaseo/protocol/song-creation";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import AsyncStorage from "@/storage/legacy-key-storage";
import { createBotRunSchedules } from "./store";
import { resolveBotRunSchedule, runScheduleHost, saveBotRunSchedule } from "./sync";

export const botRunSchedules = createBotRunSchedules(AsyncStorage);

/** Saves the person's choice for a Bot, here and on every connected computer that keeps them. */
export function rememberBotRunSchedule(dotId: string, runSchedule: SongRunSchedule): Promise<void> {
  const hosts = Object.entries(useSessionStore.getState().sessions).flatMap(
    ([serverId, session]) => {
      if (session.serverInfo?.features?.songChatCreation !== true) return [];
      const client = getHostRuntimeStore().getClient(serverId);
      return client ? [runScheduleHost(client)] : [];
    },
  );
  return saveBotRunSchedule({ dotId, runSchedule, local: botRunSchedules, hosts });
}

interface Loaded {
  key: string;
  value: SongRunSchedule | undefined;
  failed: boolean;
}

/**
 * The schedule a new chat of this Bot will get on a computer. Pass no Bot for a computer that cannot
 * create one. `failed` means it could not be read: nothing is assumed.
 */
export function useBotRunSchedule(dotId: string | undefined, serverId: string) {
  const [attempt, setAttempt] = useState(0);
  const key = dotId ? JSON.stringify([serverId, dotId]) : "";
  const [state, setState] = useState<Loaded>({ key: "", value: undefined, failed: false });
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => botRunSchedules.subscribe(retry), [retry]);
  useEffect(() => {
    let alive = true;
    if (!dotId) return;
    const load = async () => {
      const client = getHostRuntimeStore().getClient(serverId);
      if (!client) throw new Error("SONG_RUN_SCHEDULE_UNAVAILABLE");
      return resolveBotRunSchedule({
        dotId,
        local: botRunSchedules,
        host: runScheduleHost(client),
      });
    };
    void load().then(
      (value) => {
        if (alive) setState({ key, value, failed: false });
        return undefined;
      },
      () => {
        if (alive) setState({ key, value: undefined, failed: true });
      },
    );
    return () => {
      alive = false;
    };
  }, [dotId, serverId, key, attempt]);
  const current = !!dotId && state.key === key;
  return {
    ready: !dotId || (current && !state.failed),
    value: current ? state.value : undefined,
    failed: current && state.failed,
    retry,
  };
}
