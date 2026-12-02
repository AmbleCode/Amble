import type { TFunction } from "i18next";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { FileGitDecoration, FileGitStatusKind } from "./project";

const letters: Record<FileGitStatusKind, string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  untracked: "?",
  conflicted: "!",
  renamed: "R",
};
const descriptions: Record<FileGitStatusKind, string> = {
  modified: "Modified",
  added: "Added",
  deleted: "Deleted",
  untracked: "Untracked",
  conflicted: "Conflicted",
  renamed: "Renamed",
};

export function describeFileGitStatus(t: TFunction, decoration: FileGitDecoration, stale = false) {
  const status = t(`workspaceChrome.workspace.fileExplorer.gitStatus.statuses.${decoration.kind}`, {
    defaultValue: descriptions[decoration.kind],
  });
  const description = decoration.directory
    ? t("workspaceChrome.workspace.fileExplorer.gitStatus.directory", {
        count: decoration.count,
        status,
        defaultValue: "{{count}} changed files; includes {{status}}",
      })
    : status;
  return stale
    ? t("workspaceChrome.workspace.fileExplorer.gitStatus.staleDescription", {
        status: description,
        defaultValue: "{{status}}; last known Git status",
      })
    : description;
}

export function FileGitStatusBadge({
  decoration,
  stale = false,
  testID,
}: {
  decoration: FileGitDecoration | undefined;
  stale?: boolean;
  testID?: string;
}) {
  const { t } = useTranslation();
  if (!decoration) return null;
  let tone: typeof styles.danger | typeof styles.success | typeof styles.warning;
  if (decoration.kind === "conflicted" || decoration.kind === "deleted") {
    tone = styles.danger;
  } else if (decoration.kind === "added" || decoration.kind === "untracked") {
    tone = styles.success;
  } else {
    tone = styles.warning;
  }
  return (
    <Text
      style={[styles.badge, tone, stale && styles.stale]}
      accessibilityLabel={describeFileGitStatus(t, decoration, stale)}
      testID={testID}
    >
      {letters[decoration.kind]}
      {decoration.directory ? ` ${decoration.count}` : ""}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  badge: {
    flexShrink: 0,
    fontSize: theme.fontSize.sm,
    fontWeight: "600",
    marginLeft: theme.spacing[1],
  },
  danger: { color: theme.colors.statusDanger },
  success: { color: theme.colors.statusSuccess },
  warning: { color: theme.colors.statusWarning },
  stale: { color: theme.colors.foregroundMuted },
}));
