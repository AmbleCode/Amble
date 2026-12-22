// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Button } from "@/components/ui/button";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import AlertTriangle from "lucide-react-native/icons/triangle-alert";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { FileConflictComparison } from "./editor/model";

const ThemedAlertTriangle = withUnistyles(AlertTriangle);
const warningIconMapping = (theme: Theme) => ({ color: theme.colors.palette.amber[500] });

export type FileConflictAlertState =
  | {
      kind: "changed";
      canOverwrite: boolean;
      /** Present only when the base, draft and current disk contents are all known. */
      comparison?: FileConflictComparison;
      onReload(): void;
      onOverwrite(): void;
    }
  | { kind: "deleted" }
  | { kind: "checkFailed"; retrying: boolean; onRetry(): void };

export function FileConflictAlert({ state }: { state: FileConflictAlertState }) {
  const { t } = useTranslation();
  const comparison = state.kind === "changed" ? state.comparison : undefined;
  const [showComparison, setShowComparison] = useState(false);
  const toggleComparison = useCallback(() => setShowComparison((current) => !current), []);
  const compareAccessibilityState = useMemo(() => ({ expanded: showComparison }), [showComparison]);

  let title = t("panels.file.editor.changedOnDisk");
  if (state.kind === "deleted") title = t("panels.file.editor.deletedTitle");
  else if (state.kind === "checkFailed") title = t("panels.file.editor.checkFailedTitle");
  let description: string | undefined;
  if (state.kind !== "changed") description = t("panels.file.editor.preservedDescription");
  else if (state.canOverwrite) description = t("panels.file.editor.conflictDescription");

  return (
    <View style={styles.container} testID="file-conflict-alert" accessibilityRole="alert">
      <View style={styles.summary}>
        <ThemedAlertTriangle size={ICON_SIZE.sm} uniProps={warningIconMapping} />
        <View style={styles.message}>
          <Text style={styles.title}>{title}</Text>
          {description ? <Text style={styles.description}>{description}</Text> : null}
        </View>
        {state.kind !== "deleted" ? (
          <View style={styles.actions}>
            {comparison ? (
              <Button
                variant="outline"
                size="sm"
                testID="file-conflict-compare"
                accessibilityState={compareAccessibilityState}
                onPress={toggleComparison}
              >
                {t(
                  showComparison
                    ? "panels.file.editor.hideComparison"
                    : "panels.file.editor.compareVersions",
                )}
              </Button>
            ) : null}
            {state.kind === "changed" && state.canOverwrite ? (
              <Button variant="outline" size="sm" onPress={state.onOverwrite}>
                {t("panels.file.editor.overwrite")}
              </Button>
            ) : null}
            {state.kind === "changed" ? (
              <Button variant="outline" size="sm" onPress={state.onReload}>
                {t("panels.file.editor.reload")}
              </Button>
            ) : null}
            {state.kind === "checkFailed" ? (
              <Button variant="outline" size="sm" onPress={state.onRetry} loading={state.retrying}>
                {t("common.actions.retry")}
              </Button>
            ) : null}
          </View>
        ) : null}
      </View>
      {comparison && showComparison ? <ConflictVersionComparison comparison={comparison} /> : null}
    </View>
  );
}

/**
 * Read-only comparison of the three real retained contents. It never mutates the
 * draft or the file; reload and overwrite remain the only ways to resolve.
 */
function ConflictVersionComparison({ comparison }: { comparison: FileConflictComparison }) {
  const { t } = useTranslation();
  return (
    <ScrollView
      style={styles.comparison}
      contentContainerStyle={styles.comparisonContent}
      testID="file-conflict-comparison"
    >
      <ComparisonVersion
        testID="file-conflict-version-original"
        label={t("panels.file.editor.versionOriginal")}
        content={comparison.base}
      />
      <ComparisonVersion
        testID="file-conflict-version-disk"
        label={t("panels.file.editor.versionOnComputer")}
        content={comparison.disk}
      />
      <ComparisonVersion
        testID="file-conflict-version-draft"
        label={t("panels.file.editor.versionYourDraft")}
        content={comparison.draft}
      />
    </ScrollView>
  );
}

function ComparisonVersion({
  testID,
  label,
  content,
}: {
  testID: string;
  label: string;
  content: string;
}) {
  return (
    <View style={styles.comparisonVersion} testID={testID}>
      <Text style={styles.comparisonLabel}>{label}</Text>
      <Text style={styles.comparisonCode} selectable>
        {content.length > 0 ? content : " "}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.palette.amber[500],
    backgroundColor: theme.colors.surface1,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  message: {
    flex: 1,
    flexBasis: 180,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  title: {
    color: theme.colors.palette.amber[500],
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  description: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexShrink: 0,
    marginLeft: "auto",
    flexDirection: "row",
    gap: theme.spacing[2],
  },
  comparison: {
    maxHeight: 280,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  comparisonContent: {
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  comparisonVersion: {
    gap: theme.spacing[1],
  },
  comparisonLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  comparisonCode: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
}));
