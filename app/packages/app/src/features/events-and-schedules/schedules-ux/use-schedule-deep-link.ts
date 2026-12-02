import { useEffect, useRef } from "react";
import { router, useLocalSearchParams } from "expo-router";

interface DeepLinkSchedule {
  id: string;
  serverId: string;
}

/**
 * Opens one schedule for editing when the Schedules route is entered with `serverId` and
 * `scheduleId` (the "Scheduled run" link in a transcript). It waits for the list to load, acts once
 * per link, then clears the params so a later visit does not reopen the editor. A schedule that no
 * longer exists simply leaves the list as it is.
 */
export function useScheduleDeepLink<T extends DeepLinkSchedule>(input: {
  schedules: readonly T[];
  loaded: boolean;
  onOpen: (schedule: T) => void;
}): void {
  const params = useLocalSearchParams<{ serverId?: string; scheduleId?: string }>();
  const handled = useRef<string | null>(null);
  const { schedules, loaded, onOpen } = input;
  const { serverId, scheduleId } = params;

  useEffect(() => {
    if (!loaded || !serverId || !scheduleId) return;
    const key = `${serverId}:${scheduleId}`;
    if (handled.current === key) return;
    handled.current = key;
    const match = schedules.find(
      (schedule) => schedule.serverId === serverId && schedule.id === scheduleId,
    );
    if (match) onOpen(match);
    router.setParams({ serverId: undefined, scheduleId: undefined });
  }, [loaded, serverId, scheduleId, schedules, onOpen]);
}
