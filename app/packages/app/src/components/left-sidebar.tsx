// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  MobileSidebarDock,
  MobileSidebarNavigation,
  MOBILE_SIDEBAR_DOCK_CLEARANCE,
} from "@/components/sidebar/mobile-sidebar-chrome";
import { SidebarViewSlot } from "@/plugins/sidebar-view";
import { SharedSidebarSection } from "@/features/conversations/workspace-share/shared-sidebar-section";
import { useAddHost } from "@/hosts/add-host";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { Archive, GitBranch, type LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet as RNStyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Gesture,
  type GestureType,
  ScrollView as GHScrollView,
} from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { BlurTargetView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import {
  TitlebarDragRegion,
  WINDOW_CONTENT_DATASET,
} from "@/components/desktop/titlebar-drag-region";
import {
  resolveDesktopSidebarInsetLeft,
  resolveDesktopSidebarInsetTop,
  resolveDesktopSidebarWidth,
} from "@/components/desktop-sidebar-layout";
import {
  useTopBand,
  useWindowLayout,
  useWindowSafeAreaInsets,
  resolveDesktopDivisionLayout,
} from "@/window-layout";
import {
  SIDEBAR_RESIZE_ACTIVATION_OFFSET,
  SIDEBAR_RESIZE_FAIL_OFFSET,
} from "@/components/sidebar-resize-handle-layout";
import { SidebarAddProjectButton } from "@/components/sidebar/add-project-button";
import { SidebarFooterIconHighlight } from "@/components/sidebar/sidebar-footer-icon-highlight";
import { DensityIcon } from "@/components/ui/density-icon";
import { density } from "@/styles/density";
import { useLibraryView } from "@/components/sidebar/library-view";
import { SidebarDisplayPreferencesMenu } from "@/components/sidebar/display-preferences/menu";
import { SidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { SidebarToastRegion } from "@/components/sidebar/sidebar-toast-region";
import { useDesktopSidebarCloseButton } from "@/features/navigation/sidebar-collapse";
import { SidebarSelectionHost } from "@/sidebar-selection";
import { SidebarResizeHandle } from "@/components/sidebar-resize-handle";
import { Shortcut } from "@/components/ui/shortcut";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HEADER_INNER_HEIGHT, useIsCompactFormFactor } from "@/constants/layout";
import { isNative as platformIsNative } from "@/constants/platform";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useImportSession } from "@/hooks/use-import-session";
import { useShortcutKeys } from "@/hooks/use-shortcut-keys";
import {
  type SidebarProjectEntry,
  type SidebarWorkspaceEntry,
} from "@/hooks/use-sidebar-workspaces-list";
import { useSidebarModel } from "@/components/sidebar/sidebar-model";
import type { PinnedSidebarGroups } from "@/hooks/use-sidebar-pins";
import { RetainedPanelActivity } from "@/components/retained-panel";
import type { SidebarWorkspaceGroup } from "@/components/sidebar/sidebar-labels";
import type { SidebarProjectIconTarget } from "@/utils/sidebar-project-row-model";
import { type SidebarGroupMode, useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { builtinSidebarNavLabelKey } from "@/sidebar-nav/model";
import { useSidebarNavItems } from "@/sidebar-nav/use-sidebar-nav-items";
import { usePanelStore } from "@/stores/panel-store";
import { useOwnsWindowChromeCorner, WindowChromeSafeArea } from "@/utils/desktop-window";
import { useCloseAgentListGesture } from "@/mobile-panels/gestures";
import { useLeftPanelWidth } from "@/mobile-panels/provider";
import { MobilePanelOverlay } from "@/mobile-panels/presentation";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { UsageSidebarItem, UsageSidebarRoot, useUsageSummary } from "@/usage";
import { SidebarAgentListSkeleton } from "./sidebar-agent-list-skeleton";
import { SidebarCliUpdateNotice } from "@/features/providers/cli-update-notice";
import { SidebarCalloutSlot } from "./sidebar-callout-slot";
import { SidebarWorkspaceList } from "./sidebar-workspace-list";
import { QUICK_ACCESS_BAR_WIDTH } from "@/components/quick-access/layout";
import {
  NewChatRow,
  PluginHeaderRows,
  ProjectsLink,
  useHasPluginHeaderRows,
} from "@/components/quick-access/project-sidebar-header";

type SidebarTheme = ReturnType<typeof useUnistyles>["theme"];

const DEV_BUILD_LABEL = process.env.EXPO_PUBLIC_PASEO_DEV_BUILD_LABEL?.trim() || null;

interface SidebarSharedProps {
  theme: SidebarTheme;
  workspaceGroups: SidebarWorkspaceGroup[];
  projectIconTargets: SidebarProjectIconTarget[];
  pinnedGroups: PinnedSidebarGroups;
  projects: SidebarProjectEntry[];
  hasProjectsBeforeFilter: boolean;
  workspaceEntriesByKey: ReadonlyMap<string, SidebarWorkspaceEntry>;
  isInitialLoad: boolean;
  isRevalidating: boolean;
  isManualRefresh: boolean;
  groupMode: SidebarGroupMode;
  collapsedProjectKeys: ReadonlySet<string>;
  shortcutIndexByWorkspaceKey: Map<string, number>;
  toggleProjectCollapsed: (projectViewKey: string) => void;
  handleRefresh: () => void;
  handleOpenProject: () => void;
  handleImportSession: () => void;
  handleSettings: () => void;
  labels: SidebarLabels;
  handleAddHost: () => void;
  handleOpenHostSettings: (serverId: string) => void;
}

interface SidebarLabels {
  addProject: string;
  hosts: string;
  settings: string;
  searchHosts: string;
  usage: string;
  closeSidebar: string;
}

interface MobileSidebarProps extends SidebarSharedProps {
  active: boolean;
  insetsTop: number;
  insetsBottom: number;
  closeSidebar: () => void;
}

interface DesktopSidebarProps extends SidebarSharedProps {
  insetsTop: number;
  active: boolean;
  overlay: boolean;
}

export const LeftSidebar = memo(function LeftSidebar({
  active,
  desktopOverlay,
}: {
  active: boolean;
  desktopOverlay: boolean;
}) {
  const { theme } = useUnistyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const windowInsets = useWindowSafeAreaInsets();
  const isCompactLayout = useIsCompactFormFactor();
  const activeWorkspace = useActiveWorkspaceSelection();
  const showMobileAgent = usePanelStore((state) => state.showMobileAgent);

  const {
    projects,
    hasProjectsBeforeFilter,
    workspaceEntriesByKey,
    isInitialLoad,
    isRevalidating,
    refreshAll,
    workspaceGroups,
    projectIconTargets,
    pinnedGroups,
    collapsedProjectKeys,
    toggleProjectCollapsed,
    groupMode,
    shortcutModel,
  } = useSidebarModel();
  const { shortcutIndexByWorkspaceKey } = shortcutModel;

  const [isManualRefresh, setIsManualRefresh] = useState(false);

  const handleRefresh = useCallback(() => {
    setIsManualRefresh(true);
    refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!isRevalidating && isManualRefresh) {
      setIsManualRefresh(false);
    }
  }, [isRevalidating, isManualRefresh]);

  const openProjectPicker = useOpenAddProject();
  const { open: openImportSession, sheet: importSessionSheet } = useImportSession();

  // Workspace destinations close the overlay; Settings retains it for the return journey.
  const handleOpenProject = useCallback(() => {
    void openProjectPicker();
  }, [openProjectPicker]);

  const handleSettings = useCallback(() => {
    openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: isCompactLayout });
  }, [activeWorkspace, isCompactLayout]);

  const handleAddHost = useAddHost();

  const handleOpenHostSettings = useCallback(
    (serverId: string) => {
      openSettingsFromSidebar({
        workspace: activeWorkspace,
        isCompact: isCompactLayout,
        route: buildSettingsHostSectionRoute(serverId, "daemon"),
      });
    },
    [activeWorkspace, isCompactLayout],
  );

  const labels = useMemo(
    (): SidebarLabels => ({
      addProject: t("sidebar.actions.addProject"),
      hosts: t("sidebar.actions.hosts"),
      settings: t("sidebar.actions.settings"),
      searchHosts: t("sidebar.host.searchPlaceholder"),
      usage: t(builtinSidebarNavLabelKey("usage")),
      closeSidebar: t("sidebar.actions.closeSidebar"),
    }),
    [t],
  );

  const sharedProps = {
    theme,
    workspaceGroups,
    projectIconTargets,
    pinnedGroups,
    projects,
    hasProjectsBeforeFilter,
    workspaceEntriesByKey,
    isInitialLoad,
    isRevalidating,
    isManualRefresh,
    groupMode,
    collapsedProjectKeys,
    shortcutIndexByWorkspaceKey,
    toggleProjectCollapsed,
    handleRefresh,
    labels,
  };

  const handlers = {
    handleOpenProject,
    handleImportSession: openImportSession,
    handleSettings,
    handleAddHost,
    handleOpenHostSettings,
  };

  return (
    <>
      <RetainedPanelActivity active={active}>
        {isCompactLayout ? (
          // The phone navigation opens Usage, as the desktop footer does under its own root.
          <UsageSidebarRoot>
            <MobileSidebar
              {...sharedProps}
              {...handlers}
              active={active}
              insetsTop={insets.top}
              insetsBottom={insets.bottom}
              closeSidebar={showMobileAgent}
            />
          </UsageSidebarRoot>
        ) : (
          <DesktopSidebar
            {...sharedProps}
            {...handlers}
            insetsTop={resolveDesktopSidebarInsetTop({
              overlay: desktopOverlay,
              safeAreaTop: insets.top,
              windowSafeAreaTop: windowInsets.top,
            })}
            active={active}
            overlay={desktopOverlay}
          />
        )}
      </RetainedPanelActivity>
      {importSessionSheet}
    </>
  );
});

function FooterIconButton({
  buttonRef,
  onPress,
  testID,
  label,
  icon,
  iconSizeAdjustment = 0,
  shortcutKeys,
}: {
  onPress: () => void;
  testID: string;
  label: string;
  icon: LucideIcon;
  /** Only for a glyph that reads larger than the others at the same size. */
  iconSizeAdjustment?: number;
  shortcutKeys?: ReturnType<typeof useShortcutKeys>;
  buttonRef?: RefObject<View | null>;
}) {
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <Pressable
          ref={buttonRef}
          style={styles.footerIconButton}
          testID={testID}
          nativeID={testID}
          collapsable={false}
          accessible
          accessibilityLabel={label}
          accessibilityRole="button"
          onPress={onPress}
        >
          {({ hovered, pressed }) => (
            <>
              <SidebarFooterIconHighlight visible={pressed} />
              <DensityIcon
                icon={icon}
                size="md"
                sizeAdjustment={iconSizeAdjustment}
                color={hovered ? "foreground" : "foregroundMuted"}
              />
            </>
          )}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent side="top" align="center" offset={8} testID={`${testID}-tooltip`}>
        <IconTooltipContent label={label} shortcutKeys={shortcutKeys} />
      </TooltipContent>
    </Tooltip>
  );
}

function useOpenArchived(onBeforeNavigate?: () => void) {
  return useCallback(() => {
    onBeforeNavigate?.();
    useKeyboardShortcutsStore.getState().setCommandCenterOpen(true, "archived");
  }, [onBeforeNavigate]);
}

function SidebarArchivedIcon({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const shortcutKeys = useShortcutKeys("show-archived");
  return (
    <FooterIconButton
      onPress={onPress}
      testID="sidebar-archived"
      label={t("sidebar.archived.title")}
      icon={Archive}
      shortcutKeys={shortcutKeys}
    />
  );
}

function IconTooltipContent({
  label,
  shortcutKeys,
}: {
  label: string;
  shortcutKeys?: ReturnType<typeof useShortcutKeys>;
}) {
  return (
    <View style={styles.tooltipRow}>
      <Text style={styles.tooltipText}>{label}</Text>
      {shortcutKeys ? <Shortcut chord={shortcutKeys} /> : null}
    </View>
  );
}

/**
 * The wide sidebar's footer: the Usage summary and plugin rows when there are any, then the
 * Archived button. Computers, Usage, Settings and Help live in the Quick Access Bar and account menu.
 */
function DesktopSidebarFooter({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const openArchived = useOpenArchived(onBeforeNavigate);
  return (
    <UsageSidebarRoot>
      <View testID="sidebar-footer">
        <SidebarFooterRows onBeforeNavigate={onBeforeNavigate} />
        <SidebarSeparator testID="sidebar-footer-separator" />
        <View style={styles.footerArchived}>
          <SidebarArchivedIcon onPress={openArchived} />
        </View>
      </View>
    </UsageSidebarRoot>
  );
}

/**
 * The footer rows in the user's `sidebarFooterItems` order: the Usage item and plugin rows. The
 * Usage item is left out while it has no summary to show.
 */
function SidebarFooterRows({ onBeforeNavigate }: { onBeforeNavigate?: () => void }) {
  const { items } = useSidebarNavItems("footer");
  const usageSummary = useUsageSummary();
  const rowsRef = useRef<View | null>(null);
  const visibleItems = items.filter(
    (item) => item.visible && (item.kind === "plugin" || usageSummary.length > 0),
  );
  if (visibleItems.length === 0) return null;
  return (
    <View ref={rowsRef} collapsable={false} style={styles.footerRows}>
      {visibleItems.map((item) =>
        item.kind === "plugin" ? (
          <PluginSidebarItem
            key={item.key}
            group={item.group}
            section="footer"
            fallbackAnchorRef={rowsRef}
            onBeforeNavigate={onBeforeNavigate}
          />
        ) : (
          <UsageSidebarItem key={item.key} sources={usageSummary} />
        ),
      )}
    </View>
  );
}

function MobileSidebar({
  active,
  theme,
  workspaceGroups,
  projectIconTargets,
  pinnedGroups,
  projects,
  hasProjectsBeforeFilter,
  workspaceEntriesByKey,
  isInitialLoad,
  isRevalidating,
  isManualRefresh,
  groupMode,
  collapsedProjectKeys,
  shortcutIndexByWorkspaceKey,
  toggleProjectCollapsed,
  handleRefresh,
  handleOpenProject,
  handleImportSession,
  handleSettings,
  labels,
  handleAddHost,
  handleOpenHostSettings,
  insetsTop,
  insetsBottom,
  closeSidebar,
}: MobileSidebarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const blurTarget = useRef<View>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const openMore = useCallback(() => setMoreOpen(true), []);
  const gutter = width <= 360 ? 16 : 20;
  const hasActiveHostFilter = useSidebarViewStore((state) => state.hostFilters.length > 0);
  const { gesture: closeGesture, gestureRef: closeGestureRef } = useCloseAgentListGesture();

  const handleWorkspacePress = useCallback(() => {
    closeSidebar();
  }, [closeSidebar]);

  const mobileSidebarInsetStyle = useMemo(
    () => ({
      paddingTop: insetsTop,
      paddingBottom: insetsBottom,
      backgroundColor: theme.colors.surface0,
    }),
    [insetsTop, insetsBottom, theme.colors.surface0],
  );

  return (
    <MobilePanelOverlay
      panel="agent-list"
      closeGesture={closeGesture}
      panelStyle={mobileSidebarInsetStyle}
    >
      <View
        style={[
          styles.mobileCanvas,
          { width: Math.max(0, width - gutter * 2 - insets.left - insets.right) },
        ]}
        pointerEvents="auto"
      >
        <WindowChromeSafeArea placement="below" />
        <MobileSidebarNavigation
          theme={theme}
          closeSidebar={closeSidebar}
          target={blurTarget}
          handleOpenProject={handleOpenProject}
          handleImportSession={handleImportSession}
          handleAddHost={handleAddHost}
          handleOpenHostSettings={handleOpenHostSettings}
          hostsLabel={labels.hosts}
          moreOpen={moreOpen}
          onMoreOpenChange={setMoreOpen}
        />
        <BlurTargetView ref={blurTarget} style={styles.sidebarContent}>
          <SidebarViewSlot dismiss={handleWorkspacePress}>
            <SidebarToastRegion active={active}>
              <SharedSidebarSection />
              {isInitialLoad && !hasActiveHostFilter ? (
                <SidebarAgentListSkeleton />
              ) : (
                <SidebarWorkspaceList
                  collapsedProjectKeys={collapsedProjectKeys}
                  onToggleProjectCollapsed={toggleProjectCollapsed}
                  shortcutIndexByWorkspaceKey={shortcutIndexByWorkspaceKey}
                  groupMode={groupMode}
                  workspaceGroups={workspaceGroups}
                  projectIconTargets={projectIconTargets}
                  pinnedGroups={pinnedGroups}
                  projects={projects}
                  hasProjectsBeforeFilter={hasProjectsBeforeFilter}
                  workspaceEntriesByKey={workspaceEntriesByKey}
                  isRefreshing={isManualRefresh && isRevalidating}
                  onRefresh={handleRefresh}
                  onWorkspacePress={handleWorkspacePress}
                  onAddProject={handleOpenProject}
                  onImportSession={handleImportSession}
                  parentGestureRef={closeGestureRef}
                  dragGestureHostActive={active}
                  listHeaderComponent={mobileWorkspacesSectionHeaderElement}
                  listFooterComponent={mobileDockClearanceElement}
                />
              )}
              <SidebarSelectionHost active={active} workspaceEntriesByKey={workspaceEntriesByKey} />
            </SidebarToastRegion>
          </SidebarViewSlot>
        </BlurTargetView>
        <MobileSidebarDock
          theme={theme}
          closeSidebar={closeSidebar}
          handleSettings={handleSettings}
          settingsLabel={labels.settings}
          target={blurTarget}
          onOpenMore={openMore}
        />
      </View>
    </MobilePanelOverlay>
  );
}

interface SidebarNavScrollProps {
  closeGestureRef: RefObject<GestureType | undefined>;
  /** Web only: the viewport emits no window regions (see WINDOW_CONTENT_DATASET). */
  windowContent?: boolean;
  children: ReactNode;
}

// The capped, scrolling nav block shared by the mobile and desktop sidebars, with the
// divider below it. The divider is a sibling because Unistyles does not patch the
// gesture-handler ScrollView.
function SidebarNavScroll({ closeGestureRef, windowContent, children }: SidebarNavScrollProps) {
  return (
    <>
      {platformIsNative ? (
        <GHScrollView
          // Same contract as the workspace list: vertical drags scroll the nav
          // block, a clear horizontal intent still activates the close pan.
          simultaneousHandlers={closeGestureRef}
          style={styles.navScroll}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          testID="sidebar-nav-scroll"
        >
          {children}
        </GHScrollView>
      ) : (
        <ScrollView
          dataSet={windowContent ? WINDOW_CONTENT_DATASET : undefined}
          style={styles.navScroll}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
          testID="sidebar-nav-scroll"
        >
          {children}
        </ScrollView>
      )}
      <SidebarSeparator testID="sidebar-nav-separator" />
    </>
  );
}

function DesktopSidebar({
  theme,
  workspaceGroups,
  projectIconTargets,
  pinnedGroups,
  projects,
  hasProjectsBeforeFilter,
  workspaceEntriesByKey,
  isInitialLoad,
  isRevalidating,
  isManualRefresh,
  groupMode,
  collapsedProjectKeys,
  shortcutIndexByWorkspaceKey,
  toggleProjectCollapsed,
  handleRefresh,
  handleOpenProject,
  handleImportSession,
  labels,
  insetsTop,
  active,
  overlay,
}: DesktopSidebarProps) {
  const ownsTopLeft = useOwnsWindowChromeCorner("top-left");
  const hasActiveHostFilter = useSidebarViewStore((state) => state.hostFilters.length > 0);
  const setSidebarWidth = usePanelStore((state) => state.setSidebarWidth);
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const viewportWidth = windowWidth - insets.left - insets.right - QUICK_ACCESS_BAR_WIDTH;
  const divisionLayout = resolveDesktopDivisionLayout({
    geometry: useWindowLayout(),
    windowWidth,
    windowHeight,
    leftInset: insets.left,
    rightInset: insets.right,
  });
  // The Quick Access Bar stands left of this sidebar and takes its width from both.
  const dividedWidth = divisionLayout ? divisionLayout.sidebarWidth - QUICK_ACCESS_BAR_WIDTH : null;
  const visibleSidebarWidth = useLeftPanelWidth();

  const closeSidebar = usePanelStore((state) => state.showMobileAgent);
  const desktopCloseButton = useDesktopSidebarCloseButton(labels.closeSidebar);
  const { gesture: closeGesture, gestureRef: closeGestureRef } = useCloseAgentListGesture(overlay);

  const startWidth = useSharedValue(visibleSidebarWidth);
  const resizeWidth = useSharedValue(visibleSidebarWidth);
  const [resizePressed, setResizePressed] = useState(false);
  const showResizeGrip = useCallback(() => setResizePressed(true), []);
  const hideResizeGrip = useCallback(() => setResizePressed(false), []);

  useEffect(() => {
    resizeWidth.value = visibleSidebarWidth;
  }, [resizeWidth, visibleSidebarWidth]);

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(divisionLayout === null)
        .hitSlop({ left: 8, right: 8, top: 0, bottom: 0 })
        .onBegin(() => {
          scheduleOnRN(showResizeGrip);
        })
        // Horizontal intent only, so a finger dragging down the touch grip scrolls
        // the workspace list instead of resizing. Anchoring the start width to the
        // activation translation keeps the extra threshold from jumping the edge.
        .activeOffsetX([-SIDEBAR_RESIZE_ACTIVATION_OFFSET, SIDEBAR_RESIZE_ACTIVATION_OFFSET])
        .failOffsetY([-SIDEBAR_RESIZE_FAIL_OFFSET, SIDEBAR_RESIZE_FAIL_OFFSET])
        .onStart((event) => {
          startWidth.value = visibleSidebarWidth - event.translationX;
          resizeWidth.value = visibleSidebarWidth;
        })
        .onUpdate((event) => {
          // Dragging right (positive translationX) increases width
          const newWidth = startWidth.value + event.translationX;
          resizeWidth.value = resolveDesktopSidebarWidth({
            requestedWidth: newWidth,
            viewportWidth,
          });
        })
        .onEnd((_event, success) => {
          if (success) runOnJS(setSidebarWidth)(resizeWidth.value);
        })
        .onFinalize(() => {
          scheduleOnRN(hideResizeGrip);
        }),
    [
      divisionLayout,
      hideResizeGrip,
      resizeWidth,
      setSidebarWidth,
      showResizeGrip,
      startWidth,
      viewportWidth,
      visibleSidebarWidth,
    ],
  );

  const resizeAnimatedStyle = useAnimatedStyle(() => ({
    width: dividedWidth ?? resizeWidth.value,
  }));
  // The panel host gets no width of its own: the dock sizes to this view and the overlay fills the
  // window. A Reanimated width on the host reached Android after React had switched presentation,
  // and a lost update left the workspace at the dock width after the dock collapsed.
  const desktopSidebarStyle = useMemo(
    () => [staticStyles.desktopSidebar, resizeAnimatedStyle],
    [resizeAnimatedStyle],
  );
  const desktopSidebarBorderStyle = useMemo(
    () => [
      styles.desktopSidebarBorder(divisionLayout !== null),
      {
        flex: 1,
        paddingTop: insetsTop,
        paddingBottom: insets.bottom,
        paddingLeft: resolveDesktopSidebarInsetLeft({ overlay, safeAreaLeft: insets.left }),
      },
    ],
    [insetsTop, insets.bottom, insets.left, overlay, divisionLayout],
  );
  const inTopBand = useTopBand() !== null;
  // Windows and Linux draw their window controls top-right, so the sidebar has no chrome
  // row there. The strip above New Chat is then its window drag surface.
  const showsChromeRow = ownsTopLeft || Boolean(DEV_BUILD_LABEL);
  const showsDragStrip = !showsChromeRow && !inTopBand;
  const hasPluginRows = useHasPluginHeaderRows();
  return (
    <MobilePanelOverlay
      panel="agent-list"
      presentation={overlay ? "overlay" : "dock"}
      dockVisible={active}
      closeGesture={closeGesture}
    >
      <Animated.View style={desktopSidebarStyle}>
        <View style={desktopSidebarBorderStyle}>
          <View style={styles.sidebarDragArea}>
            {showsChromeRow ? (
              <View style={styles.desktopChromeRow}>
                <TitlebarDragRegion />
                {DEV_BUILD_LABEL ? (
                  <View
                    pointerEvents="none"
                    style={styles.devBuildBadge}
                    testID="dev-build-label"
                    accessibilityLabel={`Development build: ${DEV_BUILD_LABEL}`}
                  >
                    <GitBranch size={12} color={theme.colors.accentForeground} />
                    <Text numberOfLines={1} ellipsizeMode="tail" style={styles.devBuildBadgeText}>
                      {DEV_BUILD_LABEL}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {showsDragStrip ? (
              <View style={styles.desktopDragStrip} testID="sidebar-nav-drag-strip">
                <TitlebarDragRegion />
              </View>
            ) : null}
          </View>
          <NewChatRow collapseControl={desktopCloseButton} onBeforeNavigate={closeSidebar} />
          {/* The drag overlay stays above this viewport: Electron does not clip
              app-region rects to scroll viewports, so a scrolled-out row would
              still claim its no-drag rect. */}
          {hasPluginRows ? (
            <SidebarNavScroll closeGestureRef={closeGestureRef} windowContent>
              <PluginHeaderRows onBeforeNavigate={closeSidebar} />
            </SidebarNavScroll>
          ) : null}

          <View style={styles.workspaceRoom}>
            <SidebarViewSlot dismiss={closeSidebar}>
              <SidebarToastRegion active={active}>
                <SharedSidebarSection />
                {isInitialLoad && !hasActiveHostFilter ? (
                  <SidebarAgentListSkeleton />
                ) : (
                  <SidebarWorkspaceList
                    collapsedProjectKeys={collapsedProjectKeys}
                    onToggleProjectCollapsed={toggleProjectCollapsed}
                    shortcutIndexByWorkspaceKey={shortcutIndexByWorkspaceKey}
                    groupMode={groupMode}
                    workspaceGroups={workspaceGroups}
                    projectIconTargets={projectIconTargets}
                    pinnedGroups={pinnedGroups}
                    projects={projects}
                    hasProjectsBeforeFilter={hasProjectsBeforeFilter}
                    workspaceEntriesByKey={workspaceEntriesByKey}
                    isRefreshing={isManualRefresh && isRevalidating}
                    onRefresh={handleRefresh}
                    onAddProject={handleOpenProject}
                    onImportSession={handleImportSession}
                    onWorkspacePress={closeSidebar}
                    parentGestureRef={closeGestureRef}
                    dragGestureHostActive={active}
                    listHeaderComponent={projectsSectionHeaderElement}
                  />
                )}
                <SidebarSelectionHost
                  active={active}
                  workspaceEntriesByKey={workspaceEntriesByKey}
                />
              </SidebarToastRegion>
            </SidebarViewSlot>
          </View>

          <SidebarCliUpdateNotice />
          <SidebarCalloutSlot />

          <DesktopSidebarFooter onBeforeNavigate={closeSidebar} />

          {!overlay && divisionLayout === null ? (
            <SidebarResizeHandle
              edge="right"
              gesture={resizeGesture}
              pressed={resizePressed}
              testID="left-sidebar-resize-handle"
            />
          ) : null}
        </View>
      </Animated.View>
    </MobilePanelOverlay>
  );
}

function SectionHeaderActions() {
  return (
    <View style={styles.workspacesSectionActions}>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <View>
            <SidebarDisplayPreferencesMenu />
          </View>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="center" offset={8}>
          <IconTooltipContent label="Display preferences" />
        </TooltipContent>
      </Tooltip>
      <SidebarAddProjectButton />
    </View>
  );
}

function WorkspacesSectionHeader({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const view = useLibraryView((state) => state.view);
  const setView = useLibraryView((state) => state.setView);
  const openLibrary = useCallback(() => setView("library"), [setView]);
  // The phone lists the projects under one plain Projects label.
  const workingLabel = mobile
    ? t("library.projectsHeading")
    : t("sidebar.sections.backToProjects");
  const accessibilityState = useMemo(() => ({ selected: view === "library" }), [view]);
  return (
    <View style={styles.workspacesSectionHeader}>
      <View style={styles.grow}>
        <Pressable
          testID="sidebar-view-library"
          accessibilityRole="button"
          accessibilityState={accessibilityState}
          aria-pressed={view === "library"}
          onPress={openLibrary}
          style={styles.libraryView}
        >
          <Text style={mobile ? styles.libraryViewTextMobile : styles.libraryViewText}>
            {view === "working" ? workingLabel : t("library.projectsHeading")}
          </Text>
        </Pressable>
      </View>
      {mobile ? null : <SectionHeaderActions />}
    </View>
  );
}

function ProjectsSectionHeader() {
  const closeSidebar = usePanelStore((state) => state.showMobileAgent);
  return (
    <View style={styles.workspacesSectionHeader}>
      <View style={styles.grow}>
        <ProjectsLink onBeforeNavigate={closeSidebar} />
      </View>
      <SectionHeaderActions />
    </View>
  );
}

// Stable elements so the sidebar list's listHeaderComponent prop keeps identity across
// renders (neither header takes props).
const projectsSectionHeaderElement = <ProjectsSectionHeader />;
const mobileWorkspacesSectionHeaderElement = <WorkspacesSectionHeader mobile />;

// Static styles for Animated.Views — must NOT use Unistyles dynamic theme to
// avoid the "Unable to find node on an unmounted component" crash when Unistyles
// tries to patch the native node that Reanimated also manages.
const staticStyles = RNStyleSheet.create({
  desktopSidebar: {
    position: "relative" as const,
    flex: 1,
  },
});

const styles = StyleSheet.create((theme) => ({
  // The rows start flush: the chrome row, drag strip, or top band above them gives the inset.
  sidebarHeaderGroup: {
    gap: 2,
    paddingBottom: theme.spacing[1.5],
  },
  desktopDragStrip: {
    position: "relative",
    height: theme.spacing[2],
  },
  // The nav block caps at half the sidebar; a long item list scrolls inside the
  // cap instead of crowding the workspace list off a short screen.
  // Navigation gives up height first, down to one row; only then does the workspace list.
  navScroll: {
    flexGrow: 0,
    flexShrink: 1000,
    minHeight: 32,
    maxHeight: "50%",
  },
  // A short window shrinks the navigation block, not the workspace list: keep room for the
  // list's heading, one project and one workspace.
  workspaceRoom: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 136,
    minHeight: 0,
  },
  mobileCanvas: {
    flex: 1,
    minHeight: 0,
    alignSelf: "center",
    maxWidth: 620,
  },
  mobileDockClearance: { height: MOBILE_SIDEBAR_DOCK_CLEARANCE },
  sidebarContent: {
    flex: 1,
    minHeight: 0,
  },
  desktopSidebarBorder: (hasDivision: boolean) => ({
    borderRightWidth: hasDivision ? 0 : 1,
    borderRightColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceSidebar,
  }),
  sidebarDragArea: {
    position: "relative",
  },
  desktopChromeRow: {
    position: "relative",
    height: HEADER_INNER_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: "transparent",
  },
  devBuildBadge: {
    maxWidth: "60%",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  devBuildBadgeText: {
    minWidth: 0,
    flexShrink: 1,
    color: theme.colors.accentForeground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  grow: { flex: 1 },
  workspacesSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    // Rendered inside the list's content padding: the title lands at spacing[2] to align with the
    // project icons, and the trailing glyph's painted path stops inside its SVG box.
    paddingLeft: theme.spacing[2],
    paddingRight: 4,
    paddingBottom: theme.spacing[1],
  },
  workspacesSectionActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  libraryView: { minHeight: 40, justifyContent: "center" },
  libraryViewText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  // The phone's section label shares the row type size.
  libraryViewTextMobile: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  // The Archived button closes the footer, at the end of its line.
  footerArchived: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  // Usage and plugin rows, spaced like the header nav rows.
  footerRows: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    gap: 2,
  },
  footerIconButton: {
    width: density.iconButton,
    height: density.iconButton,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[1],
  },
  tooltipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  tooltipText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.popoverForeground,
  },
}));

// A component, so the style is read at render rather than when the module loads.
function MobileDockClearance() {
  return <View style={styles.mobileDockClearance} />;
}
const mobileDockClearanceElement = <MobileDockClearance />;
