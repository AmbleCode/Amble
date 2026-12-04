import { useCallback, useState, useSyncExternalStore, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { createHostBackgroundWorkModel } from "@/background-work";
import { Button } from "@/components/ui/button";
import { useScheduleMutations } from "@/hooks/use-schedule-mutations";
import { useNowEverySecond } from "@/features/agent-session/bots/bot-dock/next-run-countdown";
import { autoRestartText, findAutoRestart } from "./model";
import {
  LATER_BY_MS,
  cadenceAt,
  formatWaitingCountdown,
  scheduleIdFromBackgroundItemId,
} from "@/features/queueing/send-later/model";

/**
 * The chat's pending automatic continuation, above the message box: when it will continue, a
 * countdown, and the three things a person can do about it. Cancel stops the host's one-time
 * schedule through the existing background-work Stop. Send now and +10m move the saved time; the
 * schedule service still waits for the chat to be idle and no approval to be pending.
 */
export function AutoRestartNotice({
  model,
  serverId,
}: {
  model: ReturnType<typeof createHostBackgroundWorkModel>;
  serverId: string;
}): ReactElement | null {
  const { items, status, stops } = useSyncExternalStore(
    model.subscribe,
    model.getSnapshot,
    model.getSnapshot,
  );
  const item = findAutoRestart(items);
  const mutations = useScheduleMutations({ serverId });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = useNowEverySecond(Boolean(item?.nextRunAt && !item?.runInProgress));
  const scheduleId = scheduleIdFromBackgroundItemId(item?.id ?? "");
  const stopStatus = stops?.[item?.stopToken ?? ""]?.status;

  const moveTo = useCallback(
    (at: number) => {
      if (!scheduleId) return;
      setBusy(true);
      setError(null);
      void mutations
        .updateSchedule({ id: scheduleId, cadence: cadenceAt(at) })
        .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
        .finally(() => setBusy(false));
    },
    [mutations, scheduleId],
  );
  const sendNow = useCallback(() => moveTo(Date.now()), [moveTo]);
  const later = useCallback(() => moveTo(Date.now() + LATER_BY_MS), [moveTo]);
  const cancel = useCallback(() => {
    if (item) void model.stopItem(item);
  }, [model, item]);

  if (!item) return null;
  const text = autoRestartText(item.description);
  const countdown = formatWaitingCountdown(item.nextRunAt, now);
  const pending = busy || stopStatus === "pending";
  let cancelLabel = "Cancel";
  if (stopStatus === "pending") cancelLabel = "Cancelling...";
  else if (stopStatus === "error") cancelLabel = "Could not cancel. Retry";

  return (
    <View style={styles.card} testID="auto-restart-notice">
      <View style={styles.heading}>
        <Text style={styles.label} numberOfLines={2} accessibilityLiveRegion="polite">
          {text}
        </Text>
        {countdown ? <Text style={styles.countdown}>{countdown}</Text> : null}
      </View>
      <View style={styles.actions}>
        <Button
          variant="outline"
          size="sm"
          accessibilityLabel={`Send now. ${text}`}
          disabled={pending || !scheduleId}
          onPress={sendNow}
          testID="auto-restart-send-now"
        >
          Send now
        </Button>
        <Button
          variant="ghost"
          size="sm"
          accessibilityLabel={`Wait 10 more minutes. ${text}`}
          disabled={pending || !scheduleId}
          onPress={later}
          testID="auto-restart-later"
        >
          +10m
        </Button>
        {item.canStop && status === "ready" ? (
          <Button
            variant="ghost"
            size="sm"
            accessibilityLabel={`Cancel automatic restart. ${text}`}
            testID="auto-restart-cancel"
            disabled={stopStatus === "pending"}
            onPress={cancel}
          >
            {cancelLabel}
          </Button>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.error} numberOfLines={2}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface1,
    flexShrink: 1,
    minWidth: 0,
  },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    flexShrink: 1,
    minWidth: 0,
  },
  label: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  countdown: {
    flexShrink: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
  },
}));
