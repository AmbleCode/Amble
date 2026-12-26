import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  toolbarLabelTriggerStyle,
  toolbarLabelTriggerTextStyle,
  ToolbarLabelTriggerIcon,
} from "@/components/ui/toolbar-label-trigger";
import { extraMutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import { useWorkspace, useWorkspaceKeys } from "@/stores/session-store-hooks";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { isRepositoryWorkspace } from "./state";

const ThemedChevron = withUnistyles(ChevronDown);

function WorktreeTriggerLabel({ label, highlighted }: { label: string; highlighted: boolean }) {
  return (
    <>
      <Text style={toolbarLabelTriggerTextStyle(highlighted)} numberOfLines={1}>
        {label}
      </Text>
      <ToolbarLabelTriggerIcon>
        <ThemedChevron size={12} uniProps={extraMutedIconColorMapping} />
      </ToolbarLabelTriggerIcon>
    </>
  );
}

function WorktreeOption({
  serverId,
  workspaceKey,
  selected,
  enabled,
}: {
  serverId: string;
  workspaceKey: string;
  selected: WorkspaceDescriptor;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const workspace = useWorkspace(serverId, workspaceKey);
  const open = useCallback(() => {
    // Resolve again at selection: an open menu must not navigate to a withdrawn row.
    if (enabled && isRepositoryWorkspace(workspace, selected.projectId))
      router.push(buildHostWorkspaceRoute(serverId, workspace.id) as Href);
  }, [enabled, workspace, selected.projectId, serverId, router]);
  if (!isRepositoryWorkspace(workspace, selected.projectId)) return null;
  const description = [
    workspace.gitRuntime?.currentBranch,
    workspace.gitRuntime?.isDirty ? t("workspaceChrome.panels.repository.uncommitted") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <DropdownMenuItem
      onSelect={open}
      selected={workspace.id === selected.id}
      showSelectedCheck
      disabled={!enabled || workspace.id === selected.id}
      description={description || undefined}
      testID={`repository-worktree-option-${workspace.id}`}
    >
      {workspace.name}
    </DropdownMenuItem>
  );
}

export function RepositoryWorktreeSwitcher({
  serverId,
  workspace,
  touchTarget = false,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
  touchTarget?: boolean;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const connected = useHostRuntimeIsConnected(serverId);
  const keys = useWorkspaceKeys(serverId);
  const enabled = active && connected;
  const sorted = useMemo(
    () =>
      [...keys].sort(
        (left, right) => Number(right === workspace.id) - Number(left === workspace.id),
      ),
    [keys, workspace.id],
  );
  const triggerStyle = useCallback(
    (state: { pressed: boolean; hovered: boolean; open: boolean }) => [
      toolbarLabelTriggerStyle(state),
      touchTarget && styles.touchTarget,
    ],
    [touchTarget],
  );
  // The repository toolbar owns the caption cell; this is the value trigger inside it.
  return (
    <View style={styles.value}>
      <RetainedPanelActivity active={enabled}>
        <DropdownMenu>
          <DropdownMenuTrigger
            style={triggerStyle}
            disabled={!enabled}
            accessibilityLabel={t("workspaceChrome.panels.repository.switchWorktree", {
              name: workspace.name,
              defaultValue: "Switch worktree: {{name}}",
            })}
            testID="repository-worktree-switcher"
          >
            {({ hovered, pressed, open }) => (
              <WorktreeTriggerLabel
                label={workspace.name}
                highlighted={hovered || pressed || open}
              />
            )}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {sorted.map((key) => (
              <WorktreeOption
                key={key}
                serverId={serverId}
                workspaceKey={key}
                selected={workspace}
                enabled={enabled}
              />
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </RetainedPanelActivity>
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  value: { flexShrink: 1, minWidth: 0, flexDirection: "row" },
  touchTarget: { minHeight: CONTROL_HEIGHTS.md },
}));
