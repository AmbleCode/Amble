import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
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
export function NativeBuildTimelineView({
  snapshot,
  embedded = false,
}: {
  snapshot?: NativeBuildTimeline;
  /** Shown inside a side panel: always open, with no toggle of its own. */
  embedded?: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const [open, setExpanded] = useState(false);
  const expanded = embedded || open;
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  if (!snapshot?.current && !snapshot?.previous)
    return embedded ? <Text style={styles.note}>{t("No build steps yet.")}</Text> : null;
  return (
    <View style={styles.container} testID="native-build-timeline">
      {embedded ? null : (
        <Button
          variant="ghost"
          size={compact ? "md" : "sm"}
          accessibilityLabel={t("Build timeline")}
          accessibilityState={expansion}
          onPress={toggle}
        >
          {t("Build timeline")}
        </Button>
      )}
      {expanded ? (
        <ScrollView
          style={embedded ? styles.fill : styles.steps}
          contentContainerStyle={styles.attempts}
          nestedScrollEnabled
        >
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
  attempts: { gap: theme.spacing[4] },
  fill: { flex: 1 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
