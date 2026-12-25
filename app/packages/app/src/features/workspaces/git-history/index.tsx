import History from "lucide-react-native/icons/rotate-ccw-clock";
import { withUnistyles } from "react-native-unistyles";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAppSettings } from "@/hooks/use-settings";
import { usePaneContext } from "@/panels/pane-context";
import { definePanel } from "@/panels/panel-registry";
import { useHostFeature } from "@/runtime/host-features";
import { useWorkspaceDirectory } from "@/stores/session-store-hooks";
import type { Theme } from "@/styles/theme";
import { GitTreePanel } from "./git-tree-panel";
import { GitHistoryServerProvider, type GitHistoryTheme } from "./host";

const ThemedGitTreePanel = withUnistyles(GitTreePanel);
const themeMapping = (theme: Theme): { theme: GitHistoryTheme } => ({
  theme: {
    colors: {
      surface0: theme.colors.surface0,
      surface1: theme.colors.surface1,
      surface2: theme.colors.surface2,
      border: theme.colors.border,
      foreground: theme.colors.foreground,
      foregroundMuted: theme.colors.foregroundMuted,
      accent: theme.colors.accent,
      accentForeground: theme.colors.accentForeground,
      statusSuccess: theme.colors.statusSuccess,
      statusWarning: theme.colors.statusWarning,
      statusDanger: theme.colors.statusDanger,
    },
  },
});

/** Whether Git history is switched on here and this computer can answer it. */
export function useGitHistoryAvailable(serverId: string): boolean {
  const supported = useHostFeature(serverId, "sidebarStatsAndGitHistory");
  return useAppSettings().settings.gitHistory && supported;
}

function GitHistoryPanel() {
  const { t } = useTranslation();
  const {
    workspace: { serverId, workspaceId },
  } = usePaneContext();
  const directory = useWorkspaceDirectory(serverId, workspaceId);
  const compact = useIsCompactFormFactor();
  const available = useGitHistoryAvailable(serverId);
  if (!available) {
    return (
      <View style={styles.off} testID="git-history-off">
        <Text style={styles.offText}>{t("builtInTools.gitHistory.off")}</Text>
      </View>
    );
  }
  return (
    <GitHistoryServerProvider value={serverId}>
      <ThemedGitTreePanel directory={directory ?? null} compact={compact} uniProps={themeMapping} />
    </GitHistoryServerProvider>
  );
}

export const gitHistoryPanelRegistration = definePanel("git_history", {
  component: GitHistoryPanel,
  presentation: {
    label: (t) => t("builtInTools.gitHistory.title"),
    subtitle: (t) => t("builtInTools.gitHistory.title"),
    tooltip: (t) => t("builtInTools.gitHistory.title"),
    icon: withUnistyles(History),
  },
});

const styles = StyleSheet.create((theme) => ({
  off: { flex: 1, alignItems: "center", justifyContent: "center", padding: theme.spacing[6] },
  offText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
