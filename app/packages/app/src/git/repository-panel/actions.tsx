import { useCallback } from "react";
import { Text, View } from "react-native";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { mutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from "@/components/ui/dropdown-menu";
import { GitActionMenuItems, GitActionsSplitButton } from "@/git/actions-split-button";
import { GIT_ACTION_ICONS } from "@/git/action-icons";
import { useGitActions } from "@/git/use-actions";
import { useCheckoutGitActionsStore } from "@/git/actions-store";
import { useToast } from "@/contexts/toast-context";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { repositoryStyles as styles } from "./list-kit";

const ThemedRefresh = withUnistyles(RefreshCw);
const ThemedChevron = withUnistyles(ChevronDown);
const ThemedMore = withUnistyles(MoreHorizontal);

export function RepositoryActions({
  serverId,
  workspaceId,
  cwd,
  menuOnly = false,
  touchTarget = false,
  refreshRepository,
  repositoryPending = false,
}: {
  serverId: string;
  workspaceId: string;
  cwd: string;
  menuOnly?: boolean;
  touchTarget?: boolean;
  refreshRepository?: () => Promise<void>;
  repositoryPending?: boolean;
}) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const toast = useToast();
  const queryClient = useQueryClient();
  const refreshCheckout = useCheckoutGitActionsStore((state) => state.refresh);
  const refreshStatus = useCheckoutGitActionsStore((state) =>
    state.getStatus({ serverId, cwd, actionId: "refresh" }),
  );
  const { gitActions } = useGitActions({
    serverId,
    workspaceId,
    cwd,
    icons: GIT_ACTION_ICONS,
  });
  const refresh = useCallback(() => {
    void refreshRepository?.();
    void refreshCheckout({ serverId, cwd })
      .then(() =>
        queryClient.invalidateQueries({
          queryKey: ["branchSuggestions", serverId, workspaceId],
          exact: true,
        }),
      )
      .catch(() => {
        toast.error(t("workspace.git.diff.failedRefresh"));
      });
  }, [refreshCheckout, refreshRepository, serverId, workspaceId, cwd, toast, t, queryClient]);
  return (
    <View style={actionStyles.controls} testID="repository-actions">
      {!menuOnly && gitActions.primary && gitActions.primary.id !== "archive-workspace" ? (
        <GitActionsSplitButton gitActions={gitActions} />
      ) : (
        <DropdownMenu>
          {menuOnly ? (
            <ToolbarButton
              kind="menu"
              label={t("workspaceChrome.panels.repository.gitActions")}
              compact={touchTarget}
              style={touchTarget && actionStyles.touchControl}
              testID="changes-actions-menu-trigger"
            >
              <ThemedMore size={16} uniProps={mutedIconColorMapping} />
            </ToolbarButton>
          ) : (
            <DropdownMenuTrigger
              testID="changes-actions-menu-trigger"
              accessibilityRole="button"
              accessibilityLabel={t("workspaceChrome.panels.repository.gitActions")}
              style={styles.actionMenu}
            >
              <Text style={styles.rowName}>
                {t("workspaceChrome.panels.repository.gitActions")}
              </Text>
              <ThemedChevron size={14} uniProps={mutedIconColorMapping} />
            </DropdownMenuTrigger>
          )}
          <DropdownMenuContent align="start" testID="changes-primary-cta-menu">
            <GitActionMenuItems gitActions={gitActions} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <ToolbarButton
        compact={touchTarget}
        style={touchTarget && actionStyles.touchControl}
        label={t(
          refreshStatus === "pending"
            ? "workspace.git.diff.refreshing"
            : "workspaceChrome.panels.repository.refresh",
        )}
        disabled={!connected || refreshStatus === "pending" || repositoryPending}
        onPress={refresh}
        testID="repository-refresh"
      >
        <ThemedRefresh size={16} uniProps={mutedIconColorMapping} />
      </ToolbarButton>
    </View>
  );
}

const actionStyles = StyleSheet.create((theme) => ({
  controls: { flexDirection: "row", alignItems: "center", flexShrink: 0, gap: theme.spacing[1] },
  touchControl: { width: CONTROL_HEIGHTS.md, height: CONTROL_HEIGHTS.md },
}));
