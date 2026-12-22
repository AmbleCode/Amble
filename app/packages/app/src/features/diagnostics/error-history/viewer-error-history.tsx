import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import Activity from "lucide-react-native/icons/activity";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { Button } from "@/components/ui/button";
import { RetainedPanel } from "@/components/retained-panel";
import type { Theme } from "@/styles/theme";
import { authorizedScopeFromConnections, type ViewerAuthorizedConnection } from "./authorization";
import { ErrorHistorySection, type ErrorHistoryFollowUp } from "./error-history-section";
import { filterAuthorizedEntries } from "./scope";
import { groupRepeatedIssues, isUnresolved, representativeIssueEntry } from "./grouping";
import { useErrorHistoryStore } from "./store";

const ThemedChevron = withUnistyles(ChevronRight);
const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export function ViewerErrorHistorySection({
  connections,
  onFollowUp,
  maxWidth,
}: {
  connections?: readonly ViewerAuthorizedConnection[] | null;
  onFollowUp?: ErrorHistoryFollowUp;
  maxWidth?: number;
}) {
  const { t } = useTranslation();
  const scope = useMemo(() => authorizedScopeFromConnections(connections), [connections]);
  const entries = useErrorHistoryStore((state) => state.entries);
  const groups = useMemo(
    () => groupRepeatedIssues(filterAuthorizedEntries(entries, scope)),
    [entries, scope],
  );
  const unresolvedIds = useMemo(
    () =>
      groups
        .filter((group) => group.entries.some(isUnresolved))
        .map((group) => representativeIssueEntry(group.entries).id),
    [groups],
  );
  const [disclosure, setDisclosure] = useState<{
    expanded: boolean;
    seenIds: readonly string[];
  } | null>(null);
  // A newly recorded unresolved issue reveals recovery, even after an earlier collapse.
  const expanded =
    disclosure?.expanded === true || unresolvedIds.some((id) => !disclosure?.seenIds.includes(id));
  const toggle = useCallback(
    () => setDisclosure({ expanded: !expanded, seenIds: unresolvedIds }),
    [expanded, unresolvedIds],
  );
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const trailing = useMemo(
    () => (
      <View style={styles.trailing}>
        <Text style={styles.summary} testID="viewer-error-history-count">
          {t(
            unresolvedIds.length > 0
              ? "settings.diagnostics.errorHistory.quickUnresolvedCount"
              : "settings.diagnostics.errorHistory.quickAllCount",
            { count: unresolvedIds.length || groups.length },
          )}
        </Text>
        <View style={expanded ? styles.expandedChevron : undefined}>
          <ThemedChevron size={16} uniProps={mutedMapping} />
        </View>
      </View>
    ),
    [expanded, groups.length, t, unresolvedIds.length],
  );
  return (
    <View style={[styles.root, { maxWidth }]} testID="viewer-error-history">
      <Button
        variant="ghost"
        leftIcon={Activity}
        style={styles.toggle}
        onPress={toggle}
        accessibilityLabel={t("settings.diagnostics.errorHistory.recentTitle")}
        accessibilityState={accessibilityState}
        testID="viewer-error-history-toggle"
        trailing={trailing}
      >
        {t("settings.diagnostics.errorHistory.recentTitle")}
      </Button>
      <RetainedPanel active={expanded} style={styles.details} testID="viewer-error-history-details">
        <ErrorHistorySection authorizedScope={scope} onFollowUp={onFollowUp} heading={false} />
      </RetainedPanel>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { width: "100%", alignSelf: "center", gap: theme.spacing[3] },
  toggle: {
    justifyContent: "flex-start",
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  trailing: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  summary: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  expandedChevron: { transform: [{ rotate: "90deg" }] },
  details: { flex: 0 },
}));
