import { type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import {
  formatWaitingClock,
  formatWaitingCountdown,
  isAutoRestartSchedule,
  type WaitingRow,
} from "./model";

export interface WaitingRowActions {
  onCancel: () => void;
  onSendNow: () => void;
  onLater: () => void;
  onPause: () => void;
  onEdit: () => void;
  onSendAgain: () => void;
}

/**
 * A row waiting on usage says when the connection is back: an automatic continuation, or a message
 * sent when usage resets once the host knows that time. A message set for a time keeps the time.
 */
function waitingWhenText(row: WaitingRow, clock: string | null, now: number): string {
  if (row.kind === "not-sent") return `Was due ${clock ?? "earlier"}`;
  if (row.schedule.cadence.type === "atReset")
    return clock && Date.parse(row.at) > now ? `Back at ${clock}` : "When usage resets";
  if (!clock) return "Waiting";
  return isAutoRestartSchedule(row.schedule) ? `Back at ${clock}` : clock;
}

/**
 * One waiting chat: what it is waiting on, when, and the actions that change that. "Not sent"
 * means the host claimed the message but stopped before it left; only the owner sends it again.
 *
 * A presentational row: the screen owns the schedule mutations so several rows can be acted on at
 * once, and this row only reports which action was chosen.
 */
export function WaitingRowView({
  row,
  now,
  locale,
  pending = false,
  onCancel,
  onSendNow,
  onLater,
  onPause,
  onEdit,
  onSendAgain,
}: WaitingRowActions & {
  row: WaitingRow;
  now: number;
  locale?: string;
  pending?: boolean;
}): ReactElement {
  const reset = row.schedule.cadence.type === "atReset";
  const clock = formatWaitingClock(row.at, locale);
  const countdown = row.kind === "waiting" && !reset ? formatWaitingCountdown(row.at, now) : null;
  const parts = [waitingWhenText(row, clock, now), row.account, row.serverName].filter(
    (part): part is string => Boolean(part),
  );
  const label = `${row.title}, ${parts[0]}`;
  let badge = countdown ?? "Waiting";
  if (reset) badge = "usage";
  if (row.kind === "not-sent") badge = "Not sent";

  return (
    <View style={styles.row} testID={`waiting-row-${row.schedule.id}`}>
      <View style={styles.heading}>
        <View style={styles.text}>
          <Text style={settingsStyles.rowTitle} numberOfLines={2}>
            {row.title}
          </Text>
          <Text style={settingsStyles.rowHint} numberOfLines={2}>
            {parts.join(" · ")}
          </Text>
        </View>
        <View
          style={[
            styles.badge,
            row.kind === "not-sent" ? styles.badgeNotSent : styles.badgeWaiting,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              row.kind === "not-sent" ? styles.badgeTextNotSent : styles.badgeTextWaiting,
            ]}
            numberOfLines={1}
          >
            {badge}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        {row.kind === "not-sent" ? (
          <Button
            variant="default"
            size="sm"
            accessibilityLabel={`Send again. ${label}`}
            disabled={pending}
            onPress={onSendAgain}
            testID={`waiting-send-again-${row.schedule.id}`}
          >
            {pending ? "Sending..." : "Send again"}
          </Button>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              accessibilityLabel={`Send now. ${label}`}
              disabled={pending}
              onPress={onSendNow}
              testID={`waiting-send-now-${row.schedule.id}`}
            >
              Send now
            </Button>
            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={`Wait 10 more minutes. ${label}`}
              disabled={pending}
              onPress={onLater}
              testID={`waiting-later-${row.schedule.id}`}
            >
              +10m
            </Button>
            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={`Pause. ${label}`}
              disabled={pending}
              onPress={onPause}
              testID={`waiting-pause-${row.schedule.id}`}
            >
              Pause
            </Button>
            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={`Edit ${row.title}`}
              disabled={pending}
              onPress={onEdit}
              testID={`waiting-edit-${row.schedule.id}`}
            >
              Edit
            </Button>
            <Button
              variant="ghost"
              size="sm"
              accessibilityLabel={`Cancel waiting. ${label}`}
              disabled={pending}
              onPress={onCancel}
              testID={`waiting-cancel-${row.schedule.id}`}
            >
              Cancel
            </Button>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  heading: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
  },
  text: {
    flex: 1,
    minWidth: 0,
  },
  badge: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    flexShrink: 0,
  },
  badgeWaiting: {
    borderColor: theme.colors.borderAccent,
  },
  badgeNotSent: {
    borderColor: theme.colors.statusDanger,
  },
  badgeText: {
    fontSize: theme.fontSize.sm,
  },
  badgeTextWaiting: {
    color: theme.colors.foregroundMuted,
  },
  badgeTextNotSent: {
    color: theme.colors.statusDanger,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
}));
