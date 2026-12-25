import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { FileGitStatusPhase } from "./use-status";

const messages = {
  loading: "Loading Git status…",
  limited: "Some Git changes are unavailable. Refresh or view Changes.",
  "not-git": "Not a Git repository",
  unsupported: "Git status is unavailable on this computer",
  offline: "Git status is unavailable while this computer is offline",
  stale: "Showing last known Git status. Refresh when connected.",
  unavailable: "Git status is unavailable. Refresh to try again.",
} as const;

export function FileGitStatusState({ phase, count }: { phase: FileGitStatusPhase; count: number }) {
  const { t } = useTranslation();
  // App-only/retired sources show no source metadata, even if this tree is retained.
  // A folder that is not a Git repository has no Git status to show, so show no label.
  if (phase === "denied" || phase === "inactive" || phase === "not-git") return null;
  let text: string;
  if (phase !== "ready") {
    text = t(`workspaceChrome.workspace.fileExplorer.gitStatus.states.${phase}`, {
      defaultValue: messages[phase],
    });
  } else if (count === 0) {
    text = t("workspaceChrome.workspace.fileExplorer.gitStatus.clean", {
      defaultValue: "No Git changes",
    });
  } else {
    text = t("workspaceChrome.workspace.fileExplorer.gitStatus.changed", {
      count,
      defaultValue: "{{count}} changed files",
    });
  }
  return (
    <Text style={styles.state} testID="file-git-status-state">
      {text}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  state: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    flexShrink: 1,
  },
}));
