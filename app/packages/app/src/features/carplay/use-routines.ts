import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { validateBotsConversationTarget } from "@/features/agent-session/bots/amble-workflows/target";
import { prepareBotsSchedule } from "@/features/agent-session/bots/amble-workflows/schedule-enrollment";
import { dotsRepository } from "@/features/agent-session/bots/device-store";
import { uncertainSchedules } from "@/features/agent-session/bots/utility-pages/schedule-uncertainty";
import {
  createWatchRoutines,
  type WatchRunResult,
} from "@/features/mobile-viewer/watch-companion/routines-source";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { readCarPlayRoutines, runCarPlayRoutine, type CarPlayRoutine } from "./routines";

const REFRESH_MS = 60_000;

/** The car's routines over the watch's source, read while the car is connected and admitted. */
export function useCarRoutines({
  enabled,
  bots,
  online,
}: {
  /** The computers online now, so the list is read again as soon as one connects. */
  online: string;
  enabled: boolean;
  bots: readonly { id: string; name: string }[];
}) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const [routines, setRoutines] = useState<CarPlayRoutine[]>([]);
  // Compared as text, so a redrawn Bot picture does not read every computer again.
  const botsJson = JSON.stringify(bots.map(({ id, name }) => ({ id, name })));
  const botsRef = useRef(botsJson);
  botsRef.current = botsJson;

  const port = useMemo(() => {
    const runtime = getHostRuntimeStore();
    // Read and write on a live connection, as the watch asks before it lists or runs.
    const writable = (serverId: string) => {
      if (!enabledRef.current) return false;
      const snapshot = runtime.getSnapshot(serverId);
      const client = snapshot?.client;
      const session = useSessionStore.getState().sessions[serverId];
      if (!client || snapshot.connectionStatus !== "online" || session?.client !== client) {
        return false;
      }
      const permissions = client.getLastServerInfoMessage()?.permissions;
      return (
        permissions?.includes("workspace.read") === true && permissions.includes("workspace.write")
      );
    };
    return createWatchRoutines({
      chats(botId) {
        const saved = dotsRepository.getSnapshot();
        if (!saved.ready) return [];
        return saved.data.chats.flatMap((chat) =>
          chat.dotId === botId && chat.serverId && chat.workspaceId && chat.agentId
            ? [
                {
                  serverId: chat.serverId,
                  workspaceId: chat.workspaceId,
                  agentId: chat.agentId,
                  draftId: chat.draftId,
                  dotId: chat.dotId,
                },
              ]
            : [],
        );
      },
      client: (serverId) => (writable(serverId) ? runtime.getClient(serverId) : null),
      computer: (serverId) =>
        runtime.getHosts().find((host) => host.serverId === serverId)?.label ?? "",
      async prepare(target) {
        const client = runtime.getClient(target.serverId);
        const current = () =>
          writable(target.serverId) && runtime.getClient(target.serverId) === client;
        const validated = await validateBotsConversationTarget(target, {
          getClient: () => client,
          isConnected: current,
          isCurrent: current,
        });
        await prepareBotsSchedule(target, { validate: async () => validated });
      },
      uncertain: uncertainSchedules,
    });
  }, []);

  const reading = useRef(0);
  const refresh = useCallback(async () => {
    const attempt = ++reading.current;
    const rows = enabledRef.current
      ? await readCarPlayRoutines(port, JSON.parse(botsRef.current))
      : [];
    // A slower, older read never replaces a newer one.
    if (attempt === reading.current) setRoutines(rows);
  }, [port]);

  useEffect(() => {
    void refresh();
    if (!enabled) return;
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [botsJson, enabled, online, refresh]);

  const run = useCallback(
    async (botId: string, routineId: string, onLate: (result: WatchRunResult) => void) => {
      const result = await runCarPlayRoutine(port, botId, routineId, (late) => {
        onLate(late);
        void refresh();
      });
      void refresh();
      return result;
    },
    [port, refresh],
  );

  return useMemo(() => ({ routines, run, refresh }), [routines, run, refresh]);
}
