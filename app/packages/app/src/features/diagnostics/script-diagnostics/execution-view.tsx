import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";

export interface ScriptExecutionEventView {
  at: number;
  label: string;
  detail?: string | null;
}

export interface ScriptExecutionViewData {
  executionId: string;
  scriptName: string;
  startedAt: number;
  endedAt: number | null;
  exitCode: number | null;
  events: readonly ScriptExecutionEventView[];
  transcript: string | null;
  transcriptTruncated: boolean;
}

function formatTime(value: number): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Time unavailable" : date.toLocaleString();
}

/** One host-authorized execution; output is plain text and this view never launches a process. */
export function ScriptExecutionView({
  execution,
  onOpenLiveTerminal,
}: {
  execution: ScriptExecutionViewData;
  onOpenLiveTerminal?: () => void;
}) {
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.heading}>
        <View style={styles.titleBlock}>
          <Text style={styles.title} testID="script-execution-title">
            {execution.scriptName}
          </Text>
          <Text style={styles.subtitle}>Execution {execution.executionId}</Text>
        </View>
        {execution.exitCode !== null ? (
          <Text style={styles.exitCode}>Exit {execution.exitCode}</Text>
        ) : null}
      </View>

      <View style={styles.section} testID="script-execution-timeline">
        <Text style={styles.sectionTitle}>Run timeline</Text>
        {execution.events.length > 0 ? (
          execution.events.map((event) => (
            <View key={`${event.at}:${event.label}:${event.detail ?? ""}`} style={styles.event}>
              <Text style={styles.eventTime}>{formatTime(event.at)}</Text>
              <View style={styles.eventBody}>
                <Text style={styles.eventLabel}>{event.label}</Text>
                {event.detail ? <Text style={styles.eventDetail}>{event.detail}</Text> : null}
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.muted}>No timeline events were retained for this execution.</Text>
        )}
      </View>

      <View style={styles.section} testID="script-execution-terminal">
        <View style={styles.sectionHeader}>
          <View style={styles.titleBlock}>
            <Text style={styles.sectionTitle}>Terminal output</Text>
            <Text style={styles.muted}>Read-only transcript for this execution</Text>
          </View>
          {onOpenLiveTerminal ? (
            <Button
              size="sm"
              variant="outline"
              onPress={onOpenLiveTerminal}
              testID="script-execution-open-live-terminal"
            >
              Open live terminal
            </Button>
          ) : null}
        </View>
        {execution.transcript !== null ? (
          <View style={styles.transcriptFrame}>
            <Text selectable style={styles.transcript} testID="script-execution-transcript">
              {execution.transcript || "No output was captured for this execution."}
            </Text>
          </View>
        ) : (
          <Text style={styles.muted}>A terminal transcript is unavailable for this execution.</Text>
        )}
        {execution.transcriptTruncated ? (
          <Text style={styles.truncation} testID="script-execution-truncated">
            {"Earlier output was truncated by the host's retention limit."}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  scroll: { flex: 1 },
  content: { padding: theme.spacing[4], gap: theme.spacing[4] },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  titleBlock: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  subtitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  exitCode: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  section: { gap: theme.spacing[2] },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexWrap: "wrap",
  },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  event: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  eventTime: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  eventBody: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  eventLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  eventDetail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  transcriptFrame: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
  },
  transcript: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  truncation: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
