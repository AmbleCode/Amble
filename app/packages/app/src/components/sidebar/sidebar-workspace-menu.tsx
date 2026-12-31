// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  WorkspaceNotificationMenuTrigger,
  useWorkspaceNotificationMenuPages,
} from "@/features/navigation/notifications";
import { useMemo, type ComponentProps, type PropsWithChildren, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { GestureResponderEvent, PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Archive from "lucide-react-native/icons/archive";
import CheckSquare from "lucide-react-native/icons/square-check-big";
import Circle from "lucide-react-native/icons/circle";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Copy from "lucide-react-native/icons/copy";
import Folder from "lucide-react-native/icons/folder";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Pencil from "lucide-react-native/icons/pencil";
import Pin from "lucide-react-native/icons/pin";
import PinOff from "lucide-react-native/icons/pin-off";
import Tag from "lucide-react-native/icons/tag";
import ArchiveX from "lucide-react-native/icons/archive-x";
import CirclePlay from "lucide-react-native/icons/circle-play";
import PanelLeft from "lucide-react-native/icons/panel-left";
import PanelRight from "lucide-react-native/icons/panel-right";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useOpenBesideActions } from "@/screens/workspace/workspace-pair-deck";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { getForgePresentation, normalizeForge } from "@/git/forge";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";
import { useAppSettings } from "@/hooks/use-settings";
import { densityIconProps } from "@/styles/density";
import type { Theme } from "@/styles/theme";
import type { ShortcutKey } from "@/utils/format-shortcut";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Shortcut } from "@/components/ui/shortcut";
import { OpenInFileManagerMenuItem } from "@/workspace/open-in-file-manager/menu-item";
import { useOpenHiddenRunningChats } from "@/workspace/use-open-hidden-running-chats";
import { resolveSidebarWorkspaceAccessibilityLabel } from "@/components/sidebar/sidebar-workspace-title";
import { bySizing } from "@/components/ui/control-geometry";
import { trailingRailMargin } from "@/components/sidebar/sidebar-metrics";
import {
  workspaceServiceLabelKey,
  type WorkspaceServiceSummary,
} from "@/components/sidebar/workspace-meta-row";
import {
  useWorkspaceLabelMenuPages,
  WORKSPACE_LABEL_PAGE_ID,
  type WorkspaceLabelTarget,
} from "@/workspace-labels/picker";
import {
  useWorkspaceGroupMenuPages,
  WORKSPACE_GROUP_MENU_PAGE_ID,
} from "@/components/sidebar/workspace-groups-menu";

const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

const ThemedMoreVertical = withUnistyles(MoreVertical);
/** Larger on touch so the kebab is an easy tap target. */
const KEBAB_BOX = { touch: 32, pointer: 18 };
/** Trimmed top slop prevents overlap with the touch project '+' button immediately above. */
const KEBAB_HIT_SLOP = { top: 4, bottom: 8, left: 8, right: 8 } as const;
const ThemedCopy = withUnistyles(Copy);
const ThemedFolder = withUnistyles(Folder);
const ThemedArchive = withUnistyles(Archive);
const ThemedArchiveX = withUnistyles(ArchiveX);
const ThemedCirclePlay = withUnistyles(CirclePlay);
const ThemedCheckSquare = withUnistyles(CheckSquare);
const ThemedCircle = withUnistyles(Circle);
const ThemedPencil = withUnistyles(Pencil);
const ThemedCircleCheck = withUnistyles(CircleCheck);
const ThemedPin = withUnistyles(Pin);
const ThemedPinOff = withUnistyles(PinOff);
const ThemedTag = withUnistyles(Tag);
const ThemedPanelLeft = withUnistyles(PanelLeft);
const ThemedPanelRight = withUnistyles(PanelRight);

const openBesideLeftLeadingIcon = (
  <ThemedPanelLeft size={14} uniProps={foregroundMutedColorMapping} />
);
const openBesideRightLeadingIcon = (
  <ThemedPanelRight size={14} uniProps={foregroundMutedColorMapping} />
);
const groupLeadingIcon = <ThemedFolder size={14} uniProps={foregroundMutedColorMapping} />;
const copyLeadingIcon = <ThemedCopy size={14} uniProps={foregroundMutedColorMapping} />;
const renameLeadingIcon = <ThemedPencil size={14} uniProps={foregroundMutedColorMapping} />;
const markAsReadLeadingIcon = (
  <ThemedCircleCheck size={14} uniProps={foregroundMutedColorMapping} />
);
const markAsUnreadLeadingIcon = <ThemedCircle size={14} uniProps={foregroundMutedColorMapping} />;
const openRunningChatsLeadingIcon = (
  <ThemedCirclePlay size={14} uniProps={foregroundMutedColorMapping} />
);
const closeFinishedChatsLeadingIcon = (
  <ThemedArchiveX size={14} uniProps={foregroundMutedColorMapping} />
);
const selectLeadingIcon = <ThemedCheckSquare size={14} uniProps={foregroundMutedColorMapping} />;
const archiveLeadingIcon = <ThemedArchive size={14} uniProps={foregroundMutedColorMapping} />;
const pinLeadingIcon = <ThemedPin size={14} uniProps={foregroundMutedColorMapping} />;
const unpinLeadingIcon = <ThemedPinOff size={14} uniProps={foregroundMutedColorMapping} />;

/** Pointer-only, so it is always the kebab's pointer size. */
const ARCHIVE_BUTTON_SIZE = 18;
/** Keeps a press aimed at the kebab from landing on the one-click archive. */
const ARCHIVE_BUTTON_KEBAB_GAP = 8;
/** The width the archive button and its gap take up left of the kebab. */
export const ARCHIVE_BUTTON_FOOTPRINT = ARCHIVE_BUTTON_SIZE + ARCHIVE_BUTTON_KEBAB_GAP;

const triggerIconProps = densityIconProps("sm", foregroundMutedColorMapping);
const triggerIconHoveredProps = densityIconProps("sm", foregroundColorMapping);

function renderTriggerIcon({ hovered }: { hovered?: boolean }) {
  return <ThemedMoreVertical uniProps={hovered ? triggerIconHoveredProps : triggerIconProps} />;
}

function renderArchiveIcon({ hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return <ThemedArchive uniProps={hovered ? triggerIconHoveredProps : triggerIconProps} />;
}

/** One-click archive beside the kebab, for pointer rows that reveal it on hover. */
export function SidebarWorkspaceArchiveButton({
  workspaceKey,
  onArchive,
}: {
  workspaceKey: string;
  onArchive: () => void;
}) {
  const { t } = useTranslation();
  return (
    <PressHighlight
      hitSlop={4}
      style={archiveButtonStyle}
      onPress={onArchive}
      accessibilityRole={isWeb ? undefined : "button"}
      accessibilityLabel={t("sidebar.workspace.actions.archiveWorkspace")}
      testID={`sidebar-workspace-archive-button-${workspaceKey}`}
    >
      {renderArchiveIcon}
    </PressHighlight>
  );
}

export interface SidebarWorkspaceMenuProps {
  workspaceKey: string;
  serverId?: string;
  workspaceId?: string;
  workspaceLabels?: readonly string[];
  /** The project row this workspace sits under, which owns its groups. */
  projectViewKey?: string | null;
  onCopyPath?: () => void;
  onCopyBranchName?: () => void;
  onRename?: () => void;
  onMarkAsRead?: () => void;
  onMarkAsUnread?: () => void;
  onCloseFinishedChats?: () => void;
  closeFinishedChatsLabel?: string;
  closeFinishedChatsStatus?: "idle" | "pending";
  closeFinishedChatsPendingLabel?: string;
  onSelectWorkspace?: () => void;
  onArchive: () => void;
  archiveLabel?: string;
  archiveStatus?: "idle" | "pending" | "success";
  archivePendingLabel?: string;
  archiveShortcutKeys?: ShortcutKey[][] | null;
  isPinned?: boolean;
  onTogglePin?: () => void;
  openInFileManagerPath?: string | null;
  /**
   * Lifted so the row that reveals the kebab can keep it mounted while its menu is up. See
   * `useOpenKebabMenuVisibility`.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface SidebarWorkspaceMenuItemsProps extends Omit<
  SidebarWorkspaceMenuProps,
  "onArchive" | "open" | "onOpenChange" | "projectViewKey"
> {
  onArchive?: () => void;
  /** Whether this menu has a `Move to group` page. */
  canGroup?: boolean;
}

type MenuSurface = "context" | "dropdown";

function WorkspaceMenuItem({
  surface,
  children,
  ...props
}: PropsWithChildren<
  Omit<ComponentProps<typeof DropdownMenuItem>, "children"> & { surface: MenuSurface }
>) {
  if (surface === "context") {
    return <ContextMenuItem {...props}>{children}</ContextMenuItem>;
  }
  return <DropdownMenuItem {...props}>{children}</DropdownMenuItem>;
}

function OpenRunningChatsMenuItem({
  surface,
  workspaceKey,
  serverId,
  workspaceId,
}: {
  surface: MenuSurface;
  workspaceKey: string;
  serverId?: string;
  workspaceId?: string;
}) {
  const { t } = useTranslation();
  const { hiddenRunningChatCount, openAllRunningChats } = useOpenHiddenRunningChats({
    serverId,
    workspaceId,
  });
  if (hiddenRunningChatCount === 0) return null;
  return (
    <WorkspaceMenuItem
      surface={surface}
      testID={`sidebar-workspace-menu-open-running-chats-${workspaceKey}`}
      leading={openRunningChatsLeadingIcon}
      onSelect={openAllRunningChats}
    >
      {t("sidebar.workspace.actions.openAllRunningChats")}
    </WorkspaceMenuItem>
  );
}

/** Amble: Open beside, offered on the row's context menu only. */
function OpenBesideMenuItems({
  surface,
  workspaceKey,
  serverId,
  workspaceId,
}: {
  surface: MenuSurface;
  workspaceKey: string;
  serverId?: string;
  workspaceId?: string;
}) {
  const actions = useOpenBesideActions({ serverId, workspaceId });
  if (!actions) return null;
  return (
    <>
      <WorkspaceMenuItem
        surface={surface}
        testID={`sidebar-workspace-menu-open-beside-right-${workspaceKey}`}
        leading={openBesideRightLeadingIcon}
        onSelect={actions.openRight}
      >
        Open beside on right
      </WorkspaceMenuItem>
      <WorkspaceMenuItem
        surface={surface}
        testID={`sidebar-workspace-menu-open-beside-left-${workspaceKey}`}
        leading={openBesideLeftLeadingIcon}
        onSelect={actions.openLeft}
      >
        Open beside on left
      </WorkspaceMenuItem>
    </>
  );
}

function SidebarWorkspaceMenuItems({
  surface,
  workspaceKey,
  serverId,
  workspaceId,
  onCopyPath,
  onCopyBranchName,
  onRename,
  onMarkAsRead,
  onMarkAsUnread,
  onCloseFinishedChats,
  closeFinishedChatsLabel,
  closeFinishedChatsStatus,
  closeFinishedChatsPendingLabel,
  onSelectWorkspace,
  onArchive,
  archiveLabel,
  archiveStatus,
  archivePendingLabel,
  archiveShortcutKeys,
  isPinned,
  onTogglePin,
  openInFileManagerPath,
  canGroup,
}: SidebarWorkspaceMenuItemsProps & { surface: MenuSurface }): ReactNode {
  const { t } = useTranslation();
  const archiveTrailing = useMemo(
    () => (archiveShortcutKeys ? <Shortcut chord={archiveShortcutKeys} /> : null),
    [archiveShortcutKeys],
  );
  const labelLeading = useMemo(
    () => <ThemedTag size={14} uniProps={foregroundMutedColorMapping} />,
    [],
  );

  return (
    <>
      {surface === "context" ? (
        <OpenBesideMenuItems
          surface={surface}
          workspaceKey={workspaceKey}
          serverId={serverId}
          workspaceId={workspaceId}
        />
      ) : null}
      {onCopyPath ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-copy-path-${workspaceKey}`}
          leading={copyLeadingIcon}
          onSelect={onCopyPath}
        >
          {t("sidebar.workspace.actions.copyPath")}
        </WorkspaceMenuItem>
      ) : null}
      {onCopyBranchName ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-copy-branch-name-${workspaceKey}`}
          leading={copyLeadingIcon}
          onSelect={onCopyBranchName}
        >
          {t("sidebar.workspace.actions.copyBranchName")}
        </WorkspaceMenuItem>
      ) : null}
      {onRename ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-rename-${workspaceKey}`}
          leading={renameLeadingIcon}
          onSelect={onRename}
        >
          {t("sidebar.workspace.actions.rename")}
        </WorkspaceMenuItem>
      ) : null}
      {onMarkAsRead ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-mark-as-read-${workspaceKey}`}
          leading={markAsReadLeadingIcon}
          onSelect={onMarkAsRead}
        >
          {t("sidebar.workspace.actions.markAsRead")}
        </WorkspaceMenuItem>
      ) : null}
      {onMarkAsUnread ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-mark-as-unread-${workspaceKey}`}
          leading={markAsUnreadLeadingIcon}
          onSelect={onMarkAsUnread}
        >
          {t("sidebar.workspace.actions.markAsUnread")}
        </WorkspaceMenuItem>
      ) : null}
      {onTogglePin ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-pin-${workspaceKey}`}
          leading={isPinned ? unpinLeadingIcon : pinLeadingIcon}
          onSelect={onTogglePin}
        >
          {isPinned ? t("sidebar.workspace.actions.unpin") : t("sidebar.workspace.actions.pin")}
        </WorkspaceMenuItem>
      ) : null}
      {serverId && workspaceId ? (
        <DropdownMenuSubTrigger
          id={WORKSPACE_LABEL_PAGE_ID}
          leading={labelLeading}
          testID={`sidebar-workspace-menu-labels-${workspaceKey}`}
        >
          {t("workspaceLabels.title")}
        </DropdownMenuSubTrigger>
      ) : null}
      {canGroup ? (
        <DropdownMenuSubTrigger
          id={WORKSPACE_GROUP_MENU_PAGE_ID}
          leading={groupLeadingIcon}
          testID={`sidebar-workspace-menu-group-${workspaceKey}`}
        >
          {t("workspaceGroups.moveToGroup")}
        </DropdownMenuSubTrigger>
      ) : null}
      {serverId && workspaceId ? (
        <WorkspaceNotificationMenuTrigger serverId={serverId} workspaceId={workspaceId} />
      ) : null}
      <OpenInFileManagerMenuItem
        serverId={serverId}
        surface={surface}
        path={openInFileManagerPath}
        testID={`sidebar-workspace-menu-open-folder-${workspaceKey}`}
      />
      <OpenRunningChatsMenuItem
        surface={surface}
        workspaceKey={workspaceKey}
        serverId={serverId}
        workspaceId={workspaceId}
      />
      {onSelectWorkspace ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-select-${workspaceKey}`}
          leading={selectLeadingIcon}
          onSelect={onSelectWorkspace}
        >
          {t("sidebar.workspace.actions.select")}
        </WorkspaceMenuItem>
      ) : null}
      {onCloseFinishedChats && closeFinishedChatsLabel ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-close-finished-chats-${workspaceKey}`}
          leading={closeFinishedChatsLeadingIcon}
          status={closeFinishedChatsStatus}
          pendingLabel={closeFinishedChatsPendingLabel}
          onSelect={onCloseFinishedChats}
        >
          {closeFinishedChatsLabel}
        </WorkspaceMenuItem>
      ) : null}
      {onArchive ? (
        <WorkspaceMenuItem
          surface={surface}
          testID={`sidebar-workspace-menu-archive-${workspaceKey}`}
          leading={archiveLeadingIcon}
          trailing={archiveTrailing}
          status={archiveStatus}
          pendingLabel={archivePendingLabel}
          onSelect={onArchive}
        >
          {archiveLabel ?? t("sidebar.workspace.actions.archive")}
        </WorkspaceMenuItem>
      ) : null}
    </>
  );
}

export function SidebarWorkspaceMenu({
  workspaceKey,
  serverId,
  workspaceId,
  workspaceLabels,
  projectViewKey = null,
  onCopyPath,
  onCopyBranchName,
  onRename,
  onMarkAsRead,
  onMarkAsUnread,
  onCloseFinishedChats,
  closeFinishedChatsLabel,
  closeFinishedChatsStatus,
  closeFinishedChatsPendingLabel,
  onSelectWorkspace,
  onArchive,
  archiveLabel,
  archiveStatus,
  archivePendingLabel,
  archiveShortcutKeys,
  isPinned,
  onTogglePin,
  openInFileManagerPath,
  open,
  onOpenChange,
}: SidebarWorkspaceMenuProps) {
  const { t } = useTranslation();
  const workspaceTarget = useMemo<WorkspaceLabelTarget | null>(
    () =>
      serverId && workspaceId ? { serverId, workspaceId, labels: workspaceLabels ?? [] } : null,
    [serverId, workspaceId, workspaceLabels],
  );
  const labelPages = useWorkspaceLabelMenuPages(workspaceTarget);
  const notificationPages = useWorkspaceNotificationMenuPages(workspaceTarget);
  const groupPages = useWorkspaceGroupMenuPages(projectViewKey, workspaceKey);
  const pages = useMemo(
    () => [...labelPages, ...groupPages, ...notificationPages],
    [groupPages, labelPages, notificationPages],
  );
  return (
    <DropdownMenu compactMode="sheet" open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        hitSlop={KEBAB_HIT_SLOP}
        style={triggerStyle}
        accessibilityRole={isWeb ? undefined : "button"}
        accessibilityLabel={t("sidebar.workspace.actions.menu")}
        testID={`sidebar-workspace-kebab-${workspaceKey}`}
      >
        {renderTriggerIcon}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        width={260}
        pages={pages}
        sheetTitle={t("sidebar.workspace.actions.menu")}
      >
        <SidebarWorkspaceMenuItems
          surface="dropdown"
          canGroup={groupPages.length > 0}
          workspaceKey={workspaceKey}
          serverId={serverId}
          workspaceId={workspaceId}
          workspaceLabels={workspaceLabels}
          onCopyPath={onCopyPath}
          onCopyBranchName={onCopyBranchName}
          onRename={onRename}
          onMarkAsRead={onMarkAsRead}
          onMarkAsUnread={onMarkAsUnread}
          onCloseFinishedChats={onCloseFinishedChats}
          closeFinishedChatsLabel={closeFinishedChatsLabel}
          closeFinishedChatsStatus={closeFinishedChatsStatus}
          closeFinishedChatsPendingLabel={closeFinishedChatsPendingLabel}
          onSelectWorkspace={onSelectWorkspace}
          onArchive={onArchive}
          archiveLabel={archiveLabel}
          archiveStatus={archiveStatus}
          archivePendingLabel={archivePendingLabel}
          archiveShortcutKeys={archiveShortcutKeys}
          isPinned={isPinned}
          onTogglePin={onTogglePin}
          openInFileManagerPath={openInFileManagerPath}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type ContextTriggerProps = Omit<
  ComponentProps<typeof ContextMenuTrigger>,
  "children" | "enabledOnMobile" | "highlightStyle"
>;

export function SidebarWorkspaceContextMenu({
  children,
  contextMenuOpen,
  onContextMenuOpenChange,
  workspace,
  leadingProjectName,
  hostBadgeLabel,
  serviceSummary,
  workspaceKey,
  onCopyPath,
  onCopyBranchName,
  onRename,
  onMarkAsRead,
  onMarkAsUnread,
  onCloseFinishedChats,
  closeFinishedChatsLabel,
  closeFinishedChatsStatus,
  closeFinishedChatsPendingLabel,
  onSelectWorkspace,
  onArchive,
  archiveLabel,
  archiveStatus,
  archivePendingLabel,
  archiveShortcutKeys,
  isPinned,
  onTogglePin,
  openInFileManagerPath,
  accessibilityLabel,
  highlightStyle,
  ...triggerProps
}: PropsWithChildren<
  SidebarWorkspaceMenuItemsProps &
    ContextTriggerProps & {
      contextMenuOpen: boolean;
      onContextMenuOpenChange: (open: boolean) => void;
      workspace: SidebarWorkspaceEntry;
      leadingProjectName?: string | null;
      hostBadgeLabel?: string | null;
      serviceSummary?: WorkspaceServiceSummary | null;
      highlightStyle: ComponentProps<typeof ContextMenuTrigger>["highlightStyle"];
    }
>) {
  const {
    settings: { workspaceTitleSource },
  } = useAppSettings();
  const { t } = useTranslation();
  const pullRequestLabel = workspace.prHint
    ? t("workspace.git.pr.accessibility.pullRequest", {
        number: workspace.prHint.number,
        context: getForgePresentation(normalizeForge(workspace.prHint.forge)).changeRequestContext,
      })
    : null;
  const rowAccessibilityLabel = resolveSidebarWorkspaceAccessibilityLabel({
    workspace,
    workspaceTitleSource,
    leadingProjectName,
    hostBadgeLabel,
    pullRequestLabel,
    serviceLabel: serviceSummary
      ? t(workspaceServiceLabelKey(serviceSummary), { name: serviceSummary.name })
      : null,
    t,
  });
  const { finePointer } = usePointerCapabilities();
  const isCompact = useIsCompactFormFactor();
  // A wide browser that cannot hover (a tablet) has no other way to Open beside.
  const hasContextMenu = finePointer || (isWeb && !isCompact);
  const workspaceTarget = useMemo<WorkspaceLabelTarget | null>(
    () =>
      hasContextMenu
        ? {
            serverId: workspace.serverId,
            workspaceId: workspace.workspaceId,
            labels: workspace.labels ?? [],
          }
        : null,
    [hasContextMenu, workspace],
  );
  const labelPages = useWorkspaceLabelMenuPages(workspaceTarget);
  const notificationPages = useWorkspaceNotificationMenuPages(workspaceTarget);
  const groupPages = useWorkspaceGroupMenuPages(
    hasContextMenu ? workspace.projectViewKey : null,
    workspaceKey,
  );
  const pages = useMemo(
    () => [...labelPages, ...groupPages, ...notificationPages],
    [groupPages, labelPages, notificationPages],
  );
  const checkboxSpaceKeyProps = useMemo(() => {
    if (!isWeb || triggerProps.accessibilityRole !== "checkbox" || !triggerProps.onPress) {
      return {};
    }
    const onPress = triggerProps.onPress;
    return {
      // React Native Web's Pressable activates Space only for role="button", not checkbox.
      onKeyDown: (event: {
        key?: string;
        repeat?: boolean;
        target?: unknown;
        currentTarget?: unknown;
        preventDefault?: () => void;
      }) => {
        if (triggerProps.disabled) return;
        if (event.target !== event.currentTarget) return;
        if (event.key === " " || event.key === "Spacebar") {
          event.preventDefault?.();
          if (!event.repeat) {
            onPress(event as unknown as GestureResponderEvent);
          }
        }
      },
    };
  }, [triggerProps.accessibilityRole, triggerProps.disabled, triggerProps.onPress]);

  return (
    <ContextMenu
      open={contextMenuOpen}
      onOpenChange={onContextMenuOpenChange}
      enabledOnMobile={isWeb && !isCompact}
    >
      <ContextMenuTrigger
        {...triggerProps}
        {...checkboxSpaceKeyProps}
        accessibilityLabel={accessibilityLabel ?? rowAccessibilityLabel}
        highlightStyle={highlightStyle}
      >
        {children}
      </ContextMenuTrigger>
      {hasContextMenu ? (
        <ContextMenuContent
          align="start"
          width={260}
          testID={`sidebar-workspace-context-menu-${workspaceKey}`}
          pages={pages}
        >
          <SidebarWorkspaceMenuItems
            surface="context"
            canGroup={groupPages.length > 0}
            workspaceKey={workspaceKey}
            serverId={workspace.serverId}
            workspaceId={workspace.workspaceId}
            workspaceLabels={workspace.labels ?? []}
            onCopyPath={onCopyPath}
            onCopyBranchName={onCopyBranchName}
            onRename={onRename}
            onMarkAsRead={onMarkAsRead}
            onMarkAsUnread={onMarkAsUnread}
            onCloseFinishedChats={onCloseFinishedChats}
            closeFinishedChatsLabel={closeFinishedChatsLabel}
            closeFinishedChatsStatus={closeFinishedChatsStatus}
            closeFinishedChatsPendingLabel={closeFinishedChatsPendingLabel}
            onSelectWorkspace={onSelectWorkspace}
            onArchive={onArchive}
            archiveLabel={archiveLabel}
            archiveStatus={archiveStatus}
            archivePendingLabel={archivePendingLabel}
            archiveShortcutKeys={archiveShortcutKeys}
            isPinned={isPinned}
            onTogglePin={onTogglePin}
            openInFileManagerPath={openInFileManagerPath}
          />
        </ContextMenuContent>
      ) : null}
    </ContextMenu>
  );
}

function triggerStyle({ hovered = false }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.trigger, hovered && styles.triggerHovered];
}

function archiveButtonStyle({
  hovered = false,
}: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.archiveButton, hovered && styles.triggerHovered];
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    width: bySizing(KEBAB_BOX),
    height: bySizing(KEBAB_BOX),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
    // Center the touch box on the 20px title line it is anchored to.
    marginTop: bySizing({ touch: -6, pointer: 0 }),
    // The padded hit box grows out from the dots, which sit on the trailing glyph rail.
    marginRight: trailingRailMargin(KEBAB_BOX),
  },
  triggerHovered: {
    backgroundColor: theme.colors.interactionHighlight,
  },
  // The kebab's box without its offsets: the archive glyph fills its view box, so it needs
  // none of the nudging the three dots do.
  archiveButton: {
    width: ARCHIVE_BUTTON_SIZE,
    height: ARCHIVE_BUTTON_SIZE,
    marginRight: ARCHIVE_BUTTON_KEBAB_GAP,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
  },
}));
