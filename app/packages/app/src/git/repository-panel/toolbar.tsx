import { useCallback, useMemo, type ComponentType, type ReactNode } from "react";
import {
  Text,
  View,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import FolderGit2 from "lucide-react-native/icons/folder-git-2";
import FolderTree from "lucide-react-native/icons/folder-tree";
import GitBranch from "lucide-react-native/icons/git-branch";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Download from "lucide-react-native/icons/download";
import Menu from "lucide-react-native/icons/menu";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { BranchSwitcher } from "@/components/branch-switcher";
import { Button } from "@/components/ui/button";
import { CONTROL_HEIGHTS, mapLayout } from "@/components/ui/control-geometry";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  toolbarLabelTriggerTextStyle,
  ToolbarLabelTriggerIcon,
} from "@/components/ui/toolbar-label-trigger";
import { extraMutedIconColorMapping } from "@/components/ui/icon-button-chrome";
import { useRetainedPanelActive, RetainedPanelActivity } from "@/components/retained-panel";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useWorkspace, useWorkspaceKeys } from "@/stores/session-store-hooks";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { buildHostWorkspaceRoute } from "@/utils/host-routes";
import { RepositoryActions } from "./actions";
import { RepositoryWorktreeSwitcher } from "./worktree-switcher";
import { isRepositoryWorkspace, type RepositorySection } from "./state";

const ThemedRepository = withUnistyles(FolderGit2, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedBranch = withUnistyles(GitBranch, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedWorktree = withUnistyles(FolderTree, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedFetch = withUnistyles(Download, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedChevron = withUnistyles(ChevronDown);
const ThemedMenu = withUnistyles(Menu, (theme) => ({ color: theme.colors.foregroundMuted }));

type TriggerState = PressableStateCallbackType & { hovered?: boolean; open?: boolean };

/**
 * One identity cell of the toolbar: a leading glyph beside a caption and its value.
 * Branch and worktree values are the shared toolbar triggers, whose text is inset by
 * the trigger frame; `cellValue` pulls that frame outward so caption and value ink
 * share one rail while the hit area grows around it.
 */
function RepositoryToolbarCell({
  Icon,
  caption,
  children,
  style,
}: {
  Icon: ComponentType<{ size?: number }>;
  caption: string;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.cell, styles.identityCell, style]}>
      <View style={styles.cellIcon}>
        <Icon size={16} />
      </View>
      <View style={styles.cellBody}>
        <Text style={styles.caption} numberOfLines={1}>
          {caption}
        </Text>
        <View style={styles.cellValue}>{children}</View>
      </View>
    </View>
  );
}

function ProjectOption({
  serverId,
  workspaceKey,
  current,
  enabled,
}: {
  serverId: string;
  workspaceKey: string;
  current: WorkspaceDescriptor;
  enabled: boolean;
}) {
  const router = useRouter();
  const workspace = useWorkspace(serverId, workspaceKey);
  const open = useCallback(() => {
    if (enabled && workspace && workspace.projectId !== current.projectId)
      router.push(buildHostWorkspaceRoute(serverId, workspace.id) as Href);
  }, [enabled, workspace, current.projectId, router, serverId]);
  if (
    !workspace ||
    workspace.workspaceKind === "worktree" ||
    !isRepositoryWorkspace(workspace, workspace.projectId)
  )
    return null;
  // The current project stays marked and inert even from a linked worktree: choosing it
  // here must not move away from the selected worktree. Current worktree owns that switch.
  const currentProject = workspace.projectId === current.projectId;
  return (
    <DropdownMenuItem
      onSelect={open}
      disabled={!enabled || currentProject}
      selected={currentProject}
      showSelectedCheck
      description={workspace.name}
      testID={`repository-project-option-${workspace.id}`}
    >
      {workspace.projectDisplayName}
    </DropdownMenuItem>
  );
}

function RepositoryPickerLabel({
  caption,
  name,
  highlighted,
  compact,
}: {
  caption: string;
  name: string;
  highlighted: boolean;
  compact: boolean;
}) {
  if (compact)
    return (
      <>
        <View style={styles.compactCellIcon}>
          <ThemedRepository size={14} />
        </View>
        <View style={styles.compactCellValue}>
          <Text
            style={toolbarLabelTriggerTextStyle(highlighted)}
            numberOfLines={1}
            testID="repository-project-name"
          >
            {name}
          </Text>
          <ToolbarLabelTriggerIcon>
            <ThemedChevron size={10} uniProps={extraMutedIconColorMapping} />
          </ToolbarLabelTriggerIcon>
        </View>
      </>
    );
  return (
    <>
      <View style={styles.cellIcon}>
        <ThemedRepository size={16} />
      </View>
      <View style={styles.cellBody}>
        <Text style={styles.caption} numberOfLines={1}>
          {caption}
        </Text>
        <View style={styles.repositoryValue}>
          <Text
            style={toolbarLabelTriggerTextStyle(highlighted)}
            numberOfLines={1}
            testID="repository-project-name"
          >
            {name}
          </Text>
          <ToolbarLabelTriggerIcon>
            <ThemedChevron size={12} uniProps={extraMutedIconColorMapping} />
          </ToolbarLabelTriggerIcon>
        </View>
      </View>
    </>
  );
}

function RepositoryPicker({
  serverId,
  workspace,
  wide,
  compact,
  last = false,
  touchTarget,
}: {
  serverId: string;
  workspace: WorkspaceDescriptor;
  wide: boolean;
  compact: boolean;
  last?: boolean;
  touchTarget: boolean;
}) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const active = useRetainedPanelActive();
  const keys = useWorkspaceKeys(serverId);
  let layoutStyle: StyleProp<ViewStyle> = styles.fullRow;
  if (compact) layoutStyle = styles.compactRepositoryChip;
  else if (wide) layoutStyle = styles.repositoryWide;
  const triggerStyle = useCallback(
    (state: TriggerState) => [
      styles.cell,
      styles.repositoryCell,
      layoutStyle,
      compact && last && styles.compactCellLast,
      touchTarget && styles.touchCell,
      (state.hovered || state.pressed || state.open) && styles.highlighted,
    ],
    [compact, last, layoutStyle, touchTarget],
  );
  const caption = t("workspaceChrome.panels.repository.currentRepository", {
    defaultValue: "Current repository",
  });
  return (
    <RetainedPanelActivity active={active && connected}>
      <DropdownMenu>
        <DropdownMenuTrigger
          style={triggerStyle}
          disabled={!active || !connected}
          testID="repository-project-switcher"
          accessibilityLabel={`${caption}: ${workspace.projectDisplayName ?? workspace.name}`}
        >
          {({ hovered, pressed, open }: TriggerState) => (
            <RepositoryPickerLabel
              caption={caption}
              name={workspace.projectDisplayName ?? workspace.name}
              highlighted={Boolean(hovered || pressed || open)}
              compact={compact}
            />
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {keys.map((key) => (
            <ProjectOption
              key={key}
              serverId={serverId}
              workspaceKey={key}
              current={workspace}
              enabled={active && connected}
            />
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </RetainedPanelActivity>
  );
}

function RepositoryFetch({
  remote,
  onFetch,
  disabled,
  cell,
  compact,
  touchTarget,
}: {
  remote: string;
  onFetch: () => void;
  disabled: boolean;
  cell: boolean;
  compact: boolean;
  touchTarget: boolean;
}) {
  const { t } = useTranslation();
  const label = t("workspaceChrome.panels.repository.fetchRemote", {
    remote,
    defaultValue: "Fetch {{remote}}",
  });
  const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
  const cellStyle = useCallback(
    (state: TriggerState) => [
      styles.cell,
      styles.fetchCell,
      (state.hovered || state.pressed) && !disabled && styles.highlighted,
      disabled && styles.disabled,
    ],
    [disabled],
  );
  if (compact)
    // Opening the reviewed network form is the only effect; the icon keeps the
    // header row to one line on phones.
    return (
      <ToolbarButton
        compact
        label={label}
        disabled={disabled}
        onPress={onFetch}
        style={styles.compactAction}
        testID="repository-fetch"
      >
        <ThemedFetch size={18} uniProps={extraMutedIconColorMapping} />
      </ToolbarButton>
    );
  if (!cell)
    return (
      <Button
        variant="ghost"
        size={touchTarget ? "md" : "sm"}
        onPress={onFetch}
        disabled={disabled}
        testID="repository-fetch"
      >
        {label}
      </Button>
    );
  // The existing reviewed form owns the network effect; this cell only opens it.
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onFetch}
      style={cellStyle}
      testID="repository-fetch"
    >
      <View style={styles.cellIcon}>
        <ThemedFetch size={16} />
      </View>
      <Text style={styles.fetchLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function RepositoryViewsMenu({
  onSelect,
  onHelp,
  prContext,
  touchTarget,
  compact = false,
  showGitTools = false,
}: {
  onSelect: (section: RepositorySection) => void;
  onHelp: () => void;
  prContext?: "mr";
  touchTarget: boolean;
  compact?: boolean;
  /** Git tools lives in this menu; it is offered only for Git checkouts. */
  showGitTools?: boolean;
}) {
  const { t } = useTranslation();
  const changes = useCallback(() => onSelect("changes"), [onSelect]);
  const history = useCallback(() => onSelect("history"), [onSelect]);
  const worktrees = useCallback(() => onSelect("worktrees"), [onSelect]);
  const pullRequest = useCallback(() => onSelect("pullRequest"), [onSelect]);
  const dependencyAlerts = useCallback(() => onSelect("dependencyAlerts"), [onSelect]);
  const gitTools = useCallback(() => onSelect("gitTools"), [onSelect]);
  const triggerStyle = useCallback(
    (state: TriggerState) => [
      styles.menuTrigger,
      touchTarget && styles.touchControl,
      (state.hovered || state.pressed || state.open) && styles.highlighted,
    ],
    [touchTarget],
  );
  return (
    <DropdownMenu>
      {compact ? (
        <ToolbarButton
          kind="menu"
          compact
          style={styles.compactAction}
          label={t("workspaceChrome.panels.repository.repositoryViews", {
            defaultValue: "Repository views",
          })}
          testID="repository-views-menu"
        >
          <ThemedMenu size={18} uniProps={extraMutedIconColorMapping} />
        </ToolbarButton>
      ) : (
        <DropdownMenuTrigger
          style={triggerStyle}
          accessibilityLabel={t("workspaceChrome.panels.repository.repositoryViews", {
            defaultValue: "Repository views",
          })}
          testID="repository-views-menu"
        >
          {({ hovered, pressed, open }: TriggerState) => (
            <>
              <Text style={toolbarLabelTriggerTextStyle(Boolean(hovered || pressed || open))}>
                {t("workspaceChrome.panels.repository.repositoryName")}
              </Text>
              <ToolbarLabelTriggerIcon>
                <ThemedChevron size={12} uniProps={extraMutedIconColorMapping} />
              </ToolbarLabelTriggerIcon>
            </>
          )}
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={changes}>
          {t("workspaceChrome.panels.repository.changes")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={history}>
          {t("workspaceChrome.panels.repository.history")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={worktrees} testID="repository-section-worktrees">
          {t("workspaceChrome.panels.repository.worktrees")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={pullRequest} testID="repository-section-pullRequest">
          {t("workspaceChrome.panels.repository.pullRequest", { context: prContext })}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={dependencyAlerts} testID="repository-section-dependencyAlerts">
          {t("workspaceChrome.panels.repository.dependencyAlerts", {
            defaultValue: "Dependency alerts",
          })}
        </DropdownMenuItem>
        {showGitTools ? (
          <DropdownMenuItem onSelect={gitTools} testID="repository-section-gitTools">
            {t("panels.repository.gitToolsLabel")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onHelp} testID="repository-help-open">
          {t("workspaceChrome.panels.repository.help.action")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface RepositoryToolbarProps {
  serverId: string;
  workspace: WorkspaceDescriptor;
  currentBranch: string | null;
  isGit: boolean | null;
  compact: boolean;
  wide: boolean;
  section: RepositorySection;
  onSelect: (section: RepositorySection) => void;
  onHelp: () => void;
  onCheckoutChanged: () => void;
  refreshRepository: () => Promise<void>;
  pending: boolean;
  onFetch?: () => void;
  fetchRemote?: string;
  prContext?: "mr";
  /** Compact strips render the host/operation status in their action row. */
  statusSlot?: ReactNode;
}

export function RepositoryToolbar(props: RepositoryToolbarProps) {
  return props.wide ? (
    <WideRepositoryToolbar {...props} />
  ) : (
    <CompactRepositoryToolbar {...props} />
  );
}

/** A compact identity chip: leading glyph, the value trigger, then no caption. */
function CompactIdentityCell({
  Icon,
  last = false,
  children,
}: {
  Icon: ComponentType<{ size?: number }>;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.compactCell, last && styles.compactCellLast]}>
      <View style={styles.compactCellIcon}>
        <Icon size={14} />
      </View>
      <View style={styles.compactCellValue}>{children}</View>
    </View>
  );
}

/**
 * Narrow GitHub header: one identity line (repository, branch, worktree) and one
 * action line (sync state plus icon-only repository commands). Desktop keeps the
 * reference grid in `WideRepositoryToolbar`.
 */
function CompactRepositoryToolbar({
  serverId,
  workspace,
  currentBranch,
  isGit,
  compact,
  onSelect,
  onHelp,
  onCheckoutChanged,
  refreshRepository,
  pending,
  onFetch,
  fetchRemote,
  prContext,
  statusSlot,
}: RepositoryToolbarProps) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const fetch =
    isGit !== false && onFetch && fetchRemote ? (
      <RepositoryFetch
        remote={fetchRemote}
        onFetch={onFetch}
        disabled={!connected || pending}
        cell={false}
        compact
        touchTarget={compact}
      />
    ) : null;
  return (
    <View style={styles.compactToolbar} testID="repository-toolbar">
      <View style={styles.compactIdentityRow} testID="repository-compact-identity">
        <RepositoryPicker
          serverId={serverId}
          workspace={workspace}
          wide={false}
          compact
          last={isGit === false}
          touchTarget={compact}
        />
        {isGit !== false ? (
          <>
            <CompactIdentityCell Icon={ThemedBranch}>
              {isGit === true ? (
                <BranchSwitcher
                  serverId={serverId}
                  workspaceId={workspace.id}
                  workspaceDirectory={workspace.workspaceDirectory}
                  currentBranchName={currentBranch}
                  isGitCheckout
                  testID="repository-branch-switcher"
                  touchTarget={compact}
                  detachedLabel={t("workspaceChrome.panels.repository.detachedHead")}
                  onCheckoutChanged={onCheckoutChanged}
                />
              ) : (
                <Text style={styles.pendingValue}>
                  {t("workspaceChrome.panels.repository.loading")}
                </Text>
              )}
            </CompactIdentityCell>
            <CompactIdentityCell Icon={ThemedWorktree} last>
              <RepositoryWorktreeSwitcher
                serverId={serverId}
                workspace={workspace}
                touchTarget={compact}
              />
            </CompactIdentityCell>
          </>
        ) : null}
      </View>
      <View style={styles.compactActionRow}>
        {statusSlot ? <View style={styles.compactStatusSlot}>{statusSlot}</View> : null}
        <View style={styles.compactActions}>
          <RepositoryViewsMenu
            onSelect={onSelect}
            onHelp={onHelp}
            prContext={prContext}
            touchTarget={compact}
            compact
            showGitTools={isGit !== false}
          />
          {isGit !== false ? (
            <>
              {fetch}
              <RepositoryActions
                serverId={serverId}
                workspaceId={workspace.id}
                cwd={workspace.workspaceDirectory}
                menuOnly
                touchTarget
                refreshRepository={refreshRepository}
                repositoryPending={pending}
              />
            </>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function WideRepositoryToolbar({
  serverId,
  workspace,
  currentBranch,
  isGit,
  compact,
  onSelect,
  onHelp,
  onCheckoutChanged,
  refreshRepository,
  pending,
  onFetch,
  fetchRemote,
  prContext,
}: RepositoryToolbarProps) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const fetch =
    isGit !== false && onFetch && fetchRemote ? (
      <RepositoryFetch
        remote={fetchRemote}
        onFetch={onFetch}
        disabled={!connected || pending}
        cell
        compact={false}
        touchTarget={compact}
      />
    ) : null;
  return (
    <View style={styles.toolbar} testID="repository-toolbar">
      <RepositoryPicker
        serverId={serverId}
        workspace={workspace}
        wide
        compact={false}
        touchTarget={compact}
      />
      {isGit !== false ? (
        <>
          <RepositoryToolbarCell
            Icon={ThemedBranch}
            caption={t("workspaceChrome.panels.repository.currentBranch")}
            style={styles.identityWide}
          >
            {isGit === true ? (
              <BranchSwitcher
                serverId={serverId}
                workspaceId={workspace.id}
                workspaceDirectory={workspace.workspaceDirectory}
                currentBranchName={currentBranch}
                isGitCheckout
                testID="repository-branch-switcher"
                touchTarget={compact}
                detachedLabel={t("workspaceChrome.panels.repository.detachedHead")}
                onCheckoutChanged={onCheckoutChanged}
              />
            ) : (
              <Text style={styles.pendingValue}>
                {t("workspaceChrome.panels.repository.loading")}
              </Text>
            )}
          </RepositoryToolbarCell>
          <RepositoryToolbarCell
            Icon={ThemedWorktree}
            caption={t("workspaceChrome.panels.repository.currentWorktree", {
              defaultValue: "Current worktree",
            })}
            style={styles.identityWide}
          >
            <RepositoryWorktreeSwitcher
              serverId={serverId}
              workspace={workspace}
              touchTarget={compact}
            />
          </RepositoryToolbarCell>
          {fetch}
        </>
      ) : null}
      <View style={[styles.actions, styles.actionsWide]}>
        <View style={styles.actionGroup}>
          <RepositoryViewsMenu
            onSelect={onSelect}
            onHelp={onHelp}
            prContext={prContext}
            touchTarget={compact}
            showGitTools={isGit !== false}
          />
        </View>
        {isGit !== false ? (
          <View style={styles.actionGroup}>
            <RepositoryActions
              serverId={serverId}
              workspaceId={workspace.id}
              cwd={workspace.workspaceDirectory}
              menuOnly
              touchTarget={compact}
              refreshRepository={refreshRepository}
              repositoryPending={pending}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  // Narrow layout: two dense rows replace the reference grid.
  compactToolbar: {
    minWidth: 0,
    backgroundColor: theme.colors.surface1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  compactIdentityRow: {
    flexDirection: "row",
    alignItems: "stretch",
    minWidth: 0,
  },
  compactCell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
    minHeight: CONTROL_HEIGHTS.md,
    paddingHorizontal: theme.spacing[1.5],
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  compactCellLast: { borderRightWidth: 0 },
  // Gives the repository name slightly more of the shared identity row.
  compactRepositoryChip: {
    flexGrow: 1.2,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
    minHeight: CONTROL_HEIGHTS.md,
    paddingHorizontal: theme.spacing[1.5],
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  compactCellIcon: {
    width: theme.iconSize.sm,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  compactCellValue: { flex: 1, minWidth: 0 },
  compactActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    minWidth: 0,
    minHeight: CONTROL_HEIGHTS.md,
  },
  compactStatusSlot: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  compactActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[0.5],
    flexShrink: 0,
    marginStart: "auto",
  },
  compactAction: {
    width: CONTROL_HEIGHTS.md,
    height: CONTROL_HEIGHTS.md,
    alignItems: "center",
    justifyContent: "center",
  },
  cell: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
    minHeight: theme.spacing[12],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1.5],
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: theme.colors.border,
  },
  // Rows after the first carry the divider, so wrapped compact cells read as one grid.
  fullRow: {
    flexBasis: "100%",
    flexGrow: 1,
    borderRightWidth: 0,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  halfRow: {
    flexBasis: "50%",
    flexGrow: 1,
    flexShrink: 1,
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
  },
  repositoryCell: { flexShrink: 0 },
  // Matches the 320-point Changes/History rail below it, so the dividers share one line.
  repositoryWide: { width: 320, flexShrink: 0 },
  // Bounded like the reference toolbar: a long branch truncates inside its cell instead
  // of pushing the actions to another row. The full name stays in the accessible label.
  identityCell: { flexShrink: 1 },
  lastHalf: { borderRightWidth: 0 },
  identityWide: { flexGrow: 1, flexBasis: 180, maxWidth: 280 },
  touchCell: { minHeight: mapLayout(CONTROL_HEIGHTS.md, (height) => height + theme.spacing[2]) },
  cellIcon: {
    width: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cellBody: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  cellValue: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: 0,
    marginHorizontal: -theme.spacing[1],
  },
  // Same text box as the shared triggers, so all three values sit on one baseline.
  repositoryValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    minWidth: 0,
    paddingVertical: theme.spacing[1],
  },
  caption: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundExtraMuted,
  },
  pendingValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    paddingHorizontal: theme.spacing[1],
    paddingVertical: theme.spacing[1],
  },
  fetchCell: { flexShrink: 1, maxWidth: 200 },
  fetchLabel: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  highlighted: { backgroundColor: theme.colors.interactionHighlight },
  disabled: { opacity: theme.opacity[50] },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    minWidth: 0,
  },
  // Wraps beneath the identity cells as one row when they need the width.
  actionsWide: { flexGrow: 1, flexBasis: "auto", justifyContent: "flex-end" },
  actionsRow: { flexBasis: "100%", flexGrow: 1 },
  actionGroup: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  // Keeps Fetch, Git actions and Refresh at the end when the compact row wraps.
  trailingGroup: { marginStart: "auto" },
  menuTrigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    minHeight: CONTROL_HEIGHTS.sm,
    borderRadius: theme.borderRadius.md,
  },
  touchControl: { minHeight: CONTROL_HEIGHTS.md },
}));
