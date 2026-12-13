import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useSessionStore } from "@/stores/session-store";
import { buildLiveWireRows, type LiveWireRow } from "./model";

export function LiveWirePanel({
  serverIds,
  serverId,
  projectKey,
  hostLabels,
  availability,
  onOpen,
}: {
  serverIds: readonly string[];
  serverId: string | null;
  projectKey: string | null;
  hostLabels: ReadonlyMap<string, string>;
  availability: string;
  onOpen: (row: LiveWireRow) => void;
}) {
  const { t } = useTranslation();
  const sessions = useSessionStore((state) => state.sessions);
  const rows = useMemo(
    () => buildLiveWireRows(sessions, { serverIds, serverId, projectKey }),
    [sessions, serverIds, serverId, projectKey],
  );
  return (
    <View style={styles.panel} testID="live-wire-panel">
      <Text style={styles.muted}>
        {t("activity.liveWire.cacheNotice", {
          defaultValue:
            "Current assignments and tasks, plus coordination events cached on this device. Open a conversation for its full history.",
        })}
      </Text>
      {availability === "ready" || availability === "empty" ? null : (
        <Text style={styles.muted} accessibilityLiveRegion="polite" testID="live-wire-availability">
          {t(`activity.${availability === "no-hosts" ? "noHosts" : availability}`)}
        </Text>
      )}
      {rows.length === 0 && (availability === "ready" || availability === "empty") ? (
        <Text style={styles.muted} testID="live-wire-empty">
          {t("activity.liveWire.empty", {
            defaultValue: "No coordination events or assigned tasks available in this scope.",
          })}
        </Text>
      ) : null}
      {rows.map((row) => (
        <LiveWireEventRow
          key={row.key}
          row={row}
          hostLabel={hostLabels.get(row.serverId) ?? row.serverId}
          onOpen={onOpen}
        />
      ))}
    </View>
  );
}

const KIND_LABELS = {
  task: "Task",
  message: "Agent message",
  handoff: "Handoff",
  assignment: "Assignment",
};
const STATUS_LABELS: Record<string, string> = {
  in_progress: "In progress",
  pending: "Pending",
  completed: "Completed",
  running: "Working",
  idle: "Idle",
  initializing: "Starting",
  error: "Failed",
  failed: "Failed",
  canceled: "Canceled",
  closed: "Closed",
  executing: "In progress",
};

function LiveWireEventRow({
  row,
  hostLabel,
  onOpen,
}: {
  row: LiveWireRow;
  hostLabel: string;
  onOpen: (row: LiveWireRow) => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(row), [onOpen, row]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("activity.liveWire.open", {
        defaultValue: "Open conversation: {{title}}",
        title: row.title,
      })}
      onPress={open}
      style={styles.row}
      testID="live-wire-row"
    >
      <Text style={styles.title}>
        {t(`activity.liveWire.kind.${row.kind}`, {
          defaultValue: KIND_LABELS[row.kind],
        })}{" "}
        ·{" "}
        {t(`activity.liveWire.status.${row.status}`, {
          defaultValue: STATUS_LABELS[row.status] ?? row.status,
        })}
      </Text>
      <Text style={styles.muted}>
        {hostLabel} · {row.projectName} · {row.title}
      </Text>
      {row.text ? (
        <Text style={styles.body} numberOfLines={4}>
          {row.text}
        </Text>
      ) : null}
      {row.timestamp ? <Text style={styles.muted}>{row.timestamp.toLocaleString()}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[3] },
  row: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, fontWeight: "600" },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
