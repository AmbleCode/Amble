import { useCallback, useMemo } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { GitRepositoryCommit } from "@/git/native-tools";
import { StatusBadge } from "@/components/ui/status-badge";
import { repositoryStyles } from "./list-kit";

export function RepositoryHistoryRow({
  commit,
  selected,
  onSelect,
}: {
  commit: GitRepositoryCommit;
  selected: boolean;
  onSelect: (sha: string) => void;
}) {
  const { t } = useTranslation();
  const select = useCallback(() => onSelect(commit.sha), [commit.sha, onSelect]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const rowStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.row,
      selected && styles.selected,
      (pressed || hovered) && !selected && styles.pressed,
    ],
    [selected],
  );
  return (
    <Pressable
      onPress={select}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      testID={`commit-row-${commit.sha}`}
      style={rowStyle}
    >
      <View style={styles.subjectRow}>
        <Text style={[repositoryStyles.rowName, styles.subject]}>{commit.subject}</Text>
        {commit.isOnRemote === false ? (
          <StatusBadge label={t("workspaceChrome.panels.repository.unpushed")} />
        ) : null}
      </View>
      <View style={styles.metadata}>
        <Text style={[repositoryStyles.muted, styles.author]} numberOfLines={1}>
          {commit.authorName}
        </Text>
        <Text style={repositoryStyles.muted}>
          {commit.authorDate ? new Date(commit.authorDate).toLocaleDateString() : ""}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[1],
    borderLeftWidth: theme.borderWidth[2],
    borderLeftColor: "transparent",
  },
  selected: {
    backgroundColor: theme.colors.surface3,
    borderLeftColor: theme.colors.foregroundMuted,
  },
  pressed: { backgroundColor: theme.colors.interactionHighlight },
  metadata: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    flexWrap: "wrap",
  },
  author: { flexShrink: 1 },
  subjectRow: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  subject: { flex: 1, minWidth: 0 },
}));
