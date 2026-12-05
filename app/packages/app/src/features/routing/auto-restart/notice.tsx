import { type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { createHostBackgroundWorkModel } from "@/background-work";
import { ScheduleFormSheet } from "@/components/schedules/schedule-form-sheet";
import { Button } from "@/components/ui/button";
import { useAutoRestartCard } from "./notice-model";

/**
 * The chat's pending automatic continuation, above the message box: when it will continue, a
 * countdown, and the actions a person has. Cancel stops the host's one-time schedule through the
 * existing background-work Stop. Send now, +10m and Edit only move or open the saved schedule; the
 * schedule service still waits for the chat to be idle and no approval to be pending.
 */
export function AutoRestartNotice({
  model,
  serverId,
}: {
  model: ReturnType<typeof createHostBackgroundWorkModel>;
  serverId: string;
}): ReactElement | null {
  const card = useAutoRestartCard({ model, serverId });
  if (!card.item) return null;

  return (
    <>
      <View style={styles.card} testID="auto-restart-notice">
        <View style={styles.heading}>
          <Text style={styles.label} numberOfLines={2} accessibilityLiveRegion="polite">
            {card.text}
          </Text>
          {card.countdown ? <Text style={styles.countdown}>{card.countdown}</Text> : null}
        </View>
        <View style={styles.actions}>
          <Button
            variant="outline"
            size="sm"
            accessibilityLabel={`Send now. ${card.text}`}
            disabled={card.pending || !card.scheduleId}
            onPress={card.sendNow}
            testID="auto-restart-send-now"
          >
            Send now
          </Button>
          <Button
            variant="ghost"
            size="sm"
            accessibilityLabel={`Wait 10 more minutes. ${card.text}`}
            disabled={card.pending || !card.scheduleId}
            onPress={card.later}
            testID="auto-restart-later"
          >
            +10m
          </Button>
          <Button
            variant="ghost"
            size="sm"
            accessibilityLabel={`Edit the scheduled continuation. ${card.text}`}
            disabled={card.pending || !card.scheduleId || !card.client}
            onPress={card.edit}
            testID="auto-restart-edit"
          >
            Edit
          </Button>
          {card.canCancel ? (
            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={`Cancel automatic restart. ${card.text}`}
              testID="auto-restart-cancel"
              disabled={card.pending}
              onPress={card.cancel}
            >
              {card.cancelLabel}
            </Button>
          ) : null}
        </View>
        {card.error ? (
          <Text style={styles.error} numberOfLines={2}>
            {card.error}
          </Text>
        ) : null}
      </View>
      <ScheduleFormSheet
        serverId={serverId}
        visible={card.editing !== null}
        mode="edit"
        schedule={card.editing ?? undefined}
        onClose={card.closeEditor}
      />
    </>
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
