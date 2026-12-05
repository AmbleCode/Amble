import { useCallback, useState, useSyncExternalStore } from "react";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { createHostBackgroundWorkModel } from "@/background-work";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import { useNowEverySecond } from "@/features/agent-session/bots/bot-dock/next-run-countdown";
import { useSessionStore } from "@/stores/session-store";
import { autoRestartText, findAutoRestart } from "./model";
import {
  LATER_BY_MS,
  cadenceAt,
  formatWaitingCountdown,
  scheduleIdFromBackgroundItemId,
} from "@/features/queueing/send-later/model";

export type StopStatus = "pending" | "error" | undefined;

export function cancelActionLabel(status: StopStatus): string {
  if (status === "pending") return "Cancelling...";
  if (status === "error") return "Could not cancel. Retry";
  return "Cancel";
}

/**
 * Everything the chat's Auto Restart card reads and does. The component only renders: state and
 * the schedule mutations live here so the card has one branch-free presentation.
 */
export function useAutoRestartCard({
  model,
  serverId,
}: {
  model: ReturnType<typeof createHostBackgroundWorkModel>;
  serverId: string;
}) {
  const { items, status, stops } = useSyncExternalStore(
    model.subscribe,
    model.getSnapshot,
    model.getSnapshot,
  );
  const item = findAutoRestart(items);
  const mutations = useScheduleMutations({ serverId });
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ScheduleSummary | null>(null);
  const now = useNowEverySecond(Boolean(item?.nextRunAt && !item?.runInProgress));
  const scheduleId = scheduleIdFromBackgroundItemId(item?.id ?? "");
  const stopStatus = stops?.[item?.stopToken ?? ""]?.status;

  const moveTo = useCallback(
    (at: number) => {
      if (!scheduleId) return;
      setBusy(true);
      setError(null);
      void (async () => {
        try {
          await mutations.updateSchedule({ id: scheduleId, cadence: cadenceAt(at) });
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause));
        } finally {
          setBusy(false);
        }
      })();
    },
    [mutations, scheduleId],
  );
  const sendNow = useCallback(() => moveTo(Date.now()), [moveTo]);
  // "+10m" adds ten minutes to the saved time, not to the clock.
  const later = useCallback(() => {
    const scheduled = Date.parse(item?.nextRunAt ?? "");
    const base = Number.isFinite(scheduled) && scheduled > Date.now() ? scheduled : Date.now();
    moveTo(base + LATER_BY_MS);
  }, [item?.nextRunAt, moveTo]);
  const cancel = useCallback(() => {
    if (item) void model.stopItem(item);
  }, [model, item]);
  // The chat only carries the background-work summary; the saved schedule is fetched for the form.
  const edit = useCallback(() => {
    if (!scheduleId || !client) return;
    setError(null);
    void (async () => {
      try {
        const payload = await client.scheduleInspect({ id: scheduleId });
        if (payload.error) throw new Error(payload.error);
        if (payload.schedule) setEditing(payload.schedule);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    })();
  }, [client, scheduleId]);
  const closeEditor = useCallback(() => setEditing(null), []);

  const text = item ? autoRestartText(item.description) : "";
  return {
    item,
    text,
    now,
    scheduleId,
    client,
    error,
    editing,
    closeEditor,
    sendNow,
    later,
    cancel,
    edit,
    canCancel: Boolean(item?.canStop) && status === "ready",
    cancelLabel: cancelActionLabel(stopStatus),
    countdown: formatWaitingCountdown(item?.nextRunAt, now),
    pending: busy || stopStatus === "pending",
  };
}
