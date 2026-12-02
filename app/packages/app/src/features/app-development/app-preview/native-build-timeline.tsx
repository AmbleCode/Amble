import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type {
  NativeBuildTimeline,
  NativeBuildStep,
} from "@getpaseo/protocol/native-preview-control";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
const LABELS: Record<NativeBuildStep, string> = {
  prepare: "Project preparation",
  dependencies: "Dependencies",
  packager: "Development server",
  build: "Native build",
  boot: "Start simulator",
  install: "Install app",
  launch: "Open app",
  "first-frame": "First frame",
  "hot-reload": "Hot reload",
  "hot-restart": "Hot restart",
  archive: "Archive",
  export: "Export",
  download: "Transfer download",
};
export function NativeBuildTimelineView({ snapshot }: { snapshot?: NativeBuildTimeline }) {
  const compact = useIsCompactFormFactor();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  if (!snapshot?.current && !snapshot?.previous) return null;
  return (
    <View style={styles.container} testID="native-build-timeline">
      <Button
        variant="ghost"
        size={compact ? "md" : "sm"}
        accessibilityLabel="Build timeline"
        accessibilityState={expansion}
        onPress={toggle}
      >
        Build timeline
      </Button>
      {expanded ? (
        <ScrollView style={styles.steps} nestedScrollEnabled>
          <TimelineAttempt attempt={snapshot.current} label="Current attempt" />
          <TimelineAttempt attempt={snapshot.previous} label="Previous attempt" />
          {snapshot.truncated ? (
            <Text style={styles.note}>Some build steps were omitted.</Text>
          ) : null}
        </ScrollView>
      ) : null}
    </View>
  );
}
function TimelineAttempt({
  attempt,
  label,
}: {
  attempt: NativeBuildTimeline["current"];
  label: string;
}) {
  if (!attempt) return null;
  return (
    <View style={styles.container}>
      <Text style={styles.message}>{`${label} · ${attempt.outcome}`}</Text>
      {attempt.steps.map((step) => (
        <Text
          key={step.sequence}
          style={styles.note}
        >{`${LABELS[step.step]} · ${step.status} · ${new Date(step.observedAt).toLocaleTimeString()}${step.durationMs === undefined ? "" : ` · ${(step.durationMs / 1000).toFixed(1)} s`}${step.reason ? ` · ${step.reason.replaceAll("-", " ")}` : ""}`}</Text>
      ))}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2], flexShrink: 1 },
  steps: { maxHeight: theme.spacing[8] * 7, flexShrink: 1 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
