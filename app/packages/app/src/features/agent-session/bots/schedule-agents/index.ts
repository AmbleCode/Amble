import { useEffect, useMemo, useSyncExternalStore } from "react";
import { dotsRepository } from "../device-store";
import type { DotsData } from "../model";

/** `serverId:agentId` of every Music conversation saved on this device. */
export function botsScheduleAgentKeys(data: DotsData): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const chat of data.chats) {
    if (chat.serverId && chat.agentId) keys.add(`${chat.serverId}:${chat.agentId}`);
  }
  return keys;
}

/**
 * Music assistants own their schedules inside the Music tab. The general Schedules list uses
 * this to leave them out. Unreadable Music data yields an empty set, so nothing is hidden.
 */
export function useBotsScheduleAgentKeys(): ReadonlySet<string> {
  const snapshot = useSyncExternalStore(
    dotsRepository.subscribe,
    dotsRepository.getSnapshot,
    dotsRepository.getSnapshot,
  );
  useEffect(() => {
    void dotsRepository.load();
  }, []);
  return useMemo(
    () => (snapshot.ready ? botsScheduleAgentKeys(snapshot.data) : new Set<string>()),
    [snapshot.ready, snapshot.data],
  );
}

/** Drops schedules that target a Music conversation; other schedules keep their order. */
export function withoutBotsSchedules<
  T extends { serverId: string; target: { type: string; agentId?: string } },
>(schedules: readonly T[], botsAgentKeys: ReadonlySet<string>): T[] {
  return schedules.filter(
    (schedule) =>
      schedule.target.type !== "agent" ||
      !botsAgentKeys.has(`${schedule.serverId}:${schedule.target.agentId}`),
  );
}
