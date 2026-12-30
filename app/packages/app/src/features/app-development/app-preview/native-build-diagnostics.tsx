import { useCallback, useMemo, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type {
  NativeBuildDiagnostics,
  NativeBuildIssue,
} from "@getpaseo/protocol/native-preview-control";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { WorkspaceFileLocation } from "@/workspace/file-open";
import {
  nativeBuildIssueLocation,
  nativeBuildProgressText,
} from "./native-build-diagnostics-model";

export function NativeBuildDiagnosticsView({
  snapshot,
  onOpenSource,
  embedded = false,
}: {
  snapshot: NativeBuildDiagnostics | undefined;
  onOpenSource?(location: WorkspaceFileLocation): void;
  /** Shown inside a side panel: issues are always listed, with no toggle of their own. */
  embedded?: boolean;
}) {
  const compact = useIsCompactFormFactor();
  const { t } = useTranslation();
  const controlSize = compact ? "md" : "sm";
  const [open, setExpanded] = useState(false);
  const expanded = embedded || open;
  const expansion = useMemo(() => ({ expanded }), [expanded]);
  const toggle = useCallback(() => setExpanded((current) => !current), []);
  if (!snapshot || (!snapshot.sequence && !snapshot.issues.length))
    return embedded ? <Text style={styles.note}>{t("No build issues.")}</Text> : null;
  return (
    <View style={styles.container} testID="native-build-diagnostics">
      <Text style={styles.note} accessibilityLiveRegion="polite">
        {nativeBuildProgressText(snapshot)}
      </Text>
      {snapshot.issues.length && !embedded ? (
        <Button
          variant="ghost"
          size={controlSize}
          accessibilityLabel="Build issues"
          accessibilityState={expansion}
          onPress={toggle}
        >
          {`${expanded ? "Hide" : "Show"} ${snapshot.issues.length} build ${snapshot.issues.length === 1 ? "issue" : "issues"}`}
        </Button>
      ) : null}
      {expanded ? (
        <ScrollView style={embedded ? styles.fill : styles.issues} nestedScrollEnabled>
          {snapshot.issues.map((issue) => (
            <NativeBuildIssueRow
              key={JSON.stringify(issue)}
              issue={issue}
              onOpenSource={onOpenSource}
              size={controlSize}
            />
          ))}
        </ScrollView>
      ) : null}
      {snapshot.truncated ? (
        <Text style={styles.note}>
          Some build observations were omitted because the diagnostic limit was reached.
        </Text>
      ) : null}
    </View>
  );
}

const SEVERITY_LABEL = { error: "Error", warning: "Warning", note: "Note" };

function NativeBuildIssueRow({
  issue,
  onOpenSource,
  size,
}: {
  issue: NativeBuildIssue;
  onOpenSource?(location: WorkspaceFileLocation): void;
  size: "md" | "sm";
}) {
  const location = useMemo(() => nativeBuildIssueLocation(issue), [issue]);
  const open = useCallback(() => {
    if (location) onOpenSource?.(location);
  }, [location, onOpenSource]);
  const label = issue.location
    ? `${issue.location.path}${issue.location.line ? `:${issue.location.line}` : ""}${issue.location.column ? `:${issue.location.column}` : ""}`
    : null;
  return (
    <View style={styles.issue}>
      <Text style={styles.message}>{`${SEVERITY_LABEL[issue.severity]}: ${issue.message}`}</Text>
      {label ? <Text style={styles.note}>{label}</Text> : null}
      {location && onOpenSource ? (
        <Button
          variant="outline"
          size={size}
          accessibilityLabel={`Open source ${label}`}
          onPress={open}
        >
          Open source
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2], paddingVertical: theme.spacing[2], flexShrink: 1 },
  issues: { maxHeight: theme.spacing[8] * 6, flexShrink: 1 },
  fill: { flex: 1 },
  issue: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
