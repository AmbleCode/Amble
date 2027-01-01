// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { usePathname } from "expo-router";
import { BlurTargetView } from "expo-blur";
import GitBranch from "lucide-react-native/icons/git-branch";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform, Pressable, Text, View } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { useSharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { TitlebarDragSurface } from "@/components/desktop/titlebar-drag-surface";
import {
  resolveDesktopSidebarWidth,
  resolveSidebarRailSnap,
} from "@/components/desktop-sidebar-layout";
import { QuickAccessBar } from "@/components/quick-access/quick-access-bar";
import { QUICK_ACCESS_BAR_WIDTH } from "@/components/quick-access/layout";
import { NewChatRow, ProjectsLink } from "@/components/quick-access/project-sidebar-header";
import { RetainedPanelActivity } from "@/components/retained-panel";
import {
  SIDEBAR_RESIZE_ACTIVATION_OFFSET,
  SIDEBAR_RESIZE_FAIL_OFFSET,
} from "@/components/sidebar-resize-handle-layout";
import { SidebarResizeHandle } from "@/components/sidebar-resize-handle";
import { SidebarAddProjectButton } from "@/components/sidebar/add-project-button";
import { SidebarArchivedButton } from "@/components/sidebar/archived-button";
import type { SidebarIconHostActions } from "@/components/sidebar/icon-row/use-icon-entries";
import { SidebarIconRow } from "@/components/sidebar/icon-row/wide";
import {
  SidebarSearchButton,
  useSidebarSearchShown,
} from "@/components/sidebar/sidebar-search-button";
import { useLibraryView } from "@/components/sidebar/library-view";
import {
  MobileSidebarDock,
  MobileSidebarNavigation,
  MOBILE_SIDEBAR_DOCK_CLEARANCE,
} from "@/components/sidebar/mobile-sidebar-chrome";
import {
  SidebarListBottomInsetsProvider,
  type SidebarListBottomInsets,
} from "@/components/sidebar/sidebar-list-scroll";
import { SidebarSeparator } from "@/components/sidebar/sidebar-separator";
import { SidebarToastRegion, SidebarToastStage } from "@/components/sidebar/sidebar-toast-region";
import {
  DisplayMenuAction,
  SidebarWorkspaceList,
  useSidebarEntriesMap,
  useSidebarListMeta,
  type SidebarEntriesStore,
} from "@/components/sidebar/workspaces";
import { HEADER_INNER_HEIGHT, useIsCompactFormFactor } from "@/constants/layout";
import { SharedSidebarSection } from "@/features/conversations/workspace-share/shared-sidebar-section";
import { ComputerStatsSidebarRow } from "@/features/diagnostics/computer-stats/sidebar-row";
import { useDesktopSidebarCloseButton } from "@/features/navigation/sidebar-collapse";
import { SidebarCliUpdateNotice } from "@/features/providers/cli-update-notice";
import { ReplyCostsSidebarRow } from "@/features/work-tracking/reply-costs/sidebar-row";
import { useAddHost } from "@/hosts/add-host";
import { useImportSession } from "@/hooks/use-import-session";
import { useOpenAddProject } from "@/hooks/use-open-add-project";
import { useCloseAgentListGesture } from "@/mobile-panels/gestures";
import { MobilePanelOverlay } from "@/mobile-panels/presentation";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { useSettingsSidebarWorkspace } from "@/navigation/settings-presentation";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { SidebarViewSlot } from "@/plugins/sidebar-view";
import { useLeadingRegionLayout, useSetLeadingResizeActive } from "@/shell-layout/provider";
import { ResizableDockFrame } from "@/shell-layout/resizable-dock-frame";
import { useViewportSnapshot } from "@/shell-layout/viewport-context";
import {
  shownSidebarItems,
  useSidebarArrangement,
  type BuiltinSidebarItemId,
  type SidebarNavItem,
} from "@/sidebar-nav";
import { SidebarSelectionHost, useIsSidebarSelectionMode } from "@/sidebar-selection";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { selectPresentedMobilePanel, usePanelStore } from "@/stores/panel-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import type { Theme } from "@/styles/theme";
import { UsageSidebarItem, UsageSidebarRoot } from "@/usage";
import {
  useHasWindowChromeObstruction,
  useOwnsWindowChromeCorner,
  WindowChromeSafeArea,
} from "@/utils/desktop-window";
import { buildSettingsHostSectionRoute, buildSettingsSectionRoute } from "@/utils/host-routes";
import { useTopBand } from "@/window-layout";
import { SidebarAgentListSkeleton } from "./sidebar-agent-list-skeleton";
import { SidebarCalloutSlot } from "./sidebar-callout-slot";

const DEV_BUILD_LABEL = process.env.EXPO_PUBLIC_PASEO_DEV_BUILD_LABEL?.trim() || null;

/** The phone dock floats over the list's end, so the list leaves room for it. */
const MOBILE_DOCK_INSETS: SidebarListBottomInsets = {
  list: MOBILE_SIDEBAR_DOCK_CLEARANCE,
  toasts: MOBILE_SIDEBAR_DOCK_CLEARANCE,
};

const ThemedGitBranch = withUnistyles(GitBranch);
const accentForegroundColorMapping = (theme: Theme) => ({
  color: theme.colors.accentForeground,
});

interface SidebarLabels {
  addProject: string;
  closeSidebar: string;
  hosts: string;
  settings: string;
}

interface ResizeResult {
  nextWidth: number;
  snapped: boolean;
  success: boolean;
}

interface ResizeSession {
  baseWidth: number;
  active: boolean;
}

export const LeftSidebar = memo(function LeftSidebar({ active }: { active: boolean }) {
  const { t } = useTranslation();
  const isCompactLayout = useIsCompactFormFactor();
  const leading = useLeadingRegionLayout();
  const viewport = useViewportSnapshot();
  const pathname = usePathname();
  const activeWorkspace = useActiveWorkspaceSelection();
  const settingsSidebarWorkspace = useSettingsSidebarWorkspace();
  const sidebarOriginWorkspace = activeWorkspace ?? settingsSidebarWorkspace;
  const closeSidebar = usePanelStore((state) => state.showMobileAgent);
  const setSidebarWidth = usePanelStore((state) => state.setSidebarWidth);
  const collapseSidebar = usePanelStore((state) => state.closeDesktopAgentList);

  const openProjectPicker = useOpenAddProject();
  const { open: openImportSession, sheet: importSessionSheet } = useImportSession();

  // Workspace destinations close the overlay; Settings retains it for the return journey.
  const handleOpenProject = useCallback(() => {
    void openProjectPicker();
  }, [openProjectPicker]);

  const handleSettings = useCallback(() => {
    openSettingsFromSidebar({
      workspace: sidebarOriginWorkspace,
      isCompact: isCompactLayout,
      currentPathname: pathname,
    });
  }, [isCompactLayout, pathname, sidebarOriginWorkspace]);

  const handleAddHost = useAddHost();

  const handleManageHosts = useCallback(() => {
    openSettingsFromSidebar({
      workspace: sidebarOriginWorkspace,
      isCompact: isCompactLayout,
      currentPathname: pathname,
      route: buildSettingsSectionRoute("hosts"),
    });
  }, [isCompactLayout, pathname, sidebarOriginWorkspace]);

  const handleOpenHostSettings = useCallback(
    (serverId: string) => {
      openSettingsFromSidebar({
        workspace: sidebarOriginWorkspace,
        isCompact: isCompactLayout,
        currentPathname: pathname,
        route: buildSettingsHostSectionRoute(serverId, "daemon"),
      });
    },
    [isCompactLayout, pathname, sidebarOriginWorkspace],
  );

  const labels = useMemo(
    (): SidebarLabels => ({
      addProject: t("sidebar.actions.addProject"),
      closeSidebar: t("sidebar.actions.closeSidebar"),
      hosts: t("sidebar.actions.hosts"),
      settings: t("sidebar.actions.settings"),
    }),
    [t],
  );

  const isDocked = leading.placement === "dock";
  const isOverlay = leading.placement === "overlay";
  const isCompactSidebarOpen = usePanelStore(
    (state) => isCompactLayout && isOverlay && selectPresentedMobilePanel(state) === "agent-list",
  );
  useEffect(() => {
    if (Platform.OS !== "android" || !isCompactSidebarOpen) {
      return;
    }
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (usePanelStore.getState().mobilePanel.closingWorkspaceSidebar) return false;
      closeSidebar();
      return true;
    });
    return () => subscription.remove();
  }, [closeSidebar, isCompactSidebarOpen]);
  const hasDivision = isDocked && !leading.resizable;
  // The Quick Access Bar stands left of this sidebar and takes its width from the window, unless
  // this sidebar lists the bar's destinations itself.
  const viewportWidth = Math.max(
    0,
    viewport.width -
      viewport.safeArea.left -
      viewport.safeArea.right -
      (leading.mergesQuickAccess ? 0 : QUICK_ACCESS_BAR_WIDTH),
  );

  const { gesture: closeGesture, gestureRef: closeGestureRef } = useCloseAgentListGesture(
    leading.placement === "overlay",
  );

  // Strict drag-only Reanimated state: idle width is owned synchronously by React (`leading.width`),
  // while `dragWidth` drives an ephemeral spacer strictly during an active resize gesture.
  const startWidth = useSharedValue(leading.width);
  const dragWidth = useSharedValue(leading.width);
  const [resizePressed, setResizePressed] = useState(false);
  // While a drag is past the snap width the sidebar draws the rail it will become.
  const snappedValue = useSharedValue(false);
  const [railSnapped, setRailSnapped] = useState(false);
  const { mergesQuickAccess } = leading;
  const [resizeSession, setResizeSession] = useState<ResizeSession | null>(null);
  const isDragging =
    resizeSession !== null &&
    resizeSession.active &&
    resizeSession.baseWidth === leading.width &&
    leading.resizable;

  const setLeadingResizeActive = useSetLeadingResizeActive();
  useEffect(() => {
    setLeadingResizeActive({ active: isDragging });
    return () => {
      if (isDragging) setLeadingResizeActive({ active: false });
    };
  }, [isDragging, setLeadingResizeActive]);

  const markResizePressed = useCallback(() => {
    setResizePressed(true);
  }, []);

  const startResize = useCallback((baseWidth: number) => {
    setResizeSession({ baseWidth, active: true });
  }, []);

  const commitResize = useCallback(
    ({ nextWidth, snapped, success }: ResizeResult) => {
      // Folding into the rail keeps the saved width for the next time the sidebar opens.
      if (success && snapped) collapseSidebar();
      else if (success && nextWidth !== leading.width) setSidebarWidth(nextWidth);
      setResizeSession(null);
    },
    [collapseSidebar, leading.width, setSidebarWidth],
  );

  const finalizeResize = useCallback(() => {
    setResizePressed(false);
    setResizeSession(null);
    setRailSnapped(false);
  }, []);

  const resizeGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(leading.resizable)
        .hitSlop({ left: 8, right: 8, top: 0, bottom: 0 })
        .onBegin(() => {
          scheduleOnRN(markResizePressed);
        })
        // Horizontal intent only, so a finger dragging down the touch grip scrolls
        // the workspace list instead of resizing. Anchoring the start width to the
        // activation translation keeps the extra threshold from jumping the edge.
        .activeOffsetX([-SIDEBAR_RESIZE_ACTIVATION_OFFSET, SIDEBAR_RESIZE_ACTIVATION_OFFSET])
        .failOffsetY([-SIDEBAR_RESIZE_FAIL_OFFSET, SIDEBAR_RESIZE_FAIL_OFFSET])
        .onStart((event) => {
          startWidth.value = leading.width - event.translationX;
          dragWidth.value = leading.width;
          snappedValue.value = false;
          scheduleOnRN(startResize, leading.width);
        })
        .onUpdate((event) => {
          const newWidth = startWidth.value + event.translationX;
          const snapped = resolveSidebarRailSnap({
            requestedWidth: newWidth,
            snapped: snappedValue.value,
          });
          if (snapped !== snappedValue.value) {
            snappedValue.value = snapped;
            scheduleOnRN(setRailSnapped, snapped);
          }
          // A sidebar that lists the destinations leaves the rail behind; beside the rail it
          // leaves nothing, because the rail is already drawn.
          const railWidth = mergesQuickAccess ? QUICK_ACCESS_BAR_WIDTH : 0;
          dragWidth.value = snapped
            ? railWidth
            : resolveDesktopSidebarWidth({ requestedWidth: newWidth, viewportWidth });
        })
        .onEnd((_event, success) => {
          scheduleOnRN(commitResize, {
            nextWidth: dragWidth.value,
            snapped: snappedValue.value,
            success,
          });
        })
        .onFinalize(() => {
          scheduleOnRN(finalizeResize);
        }),
    [
      commitResize,
      dragWidth,
      finalizeResize,
      leading.resizable,
      leading.width,
      markResizePressed,
      mergesQuickAccess,
      snappedValue,
      startResize,
      startWidth,
      viewportWidth,
    ],
  );

  const sidebarSurfaceStyle = useMemo(
    () => [
      isCompactLayout ? styles.mobileSurface : styles.sidebarSurface(!hasDivision),
      {
        paddingTop: leading.insets.top,
        paddingBottom: leading.insets.bottom,
        paddingLeft: isCompactLayout ? 0 : leading.insets.left,
        paddingRight: isCompactLayout ? 0 : leading.insets.right,
      },
    ],
    [
      hasDivision,
      isCompactLayout,
      leading.insets.bottom,
      leading.insets.left,
      leading.insets.right,
      leading.insets.top,
    ],
  );

  return (
    <>
      <RetainedPanelActivity active={active}>
        <MobilePanelOverlay
          panel="agent-list"
          presentation={isOverlay ? "overlay" : "dock"}
          dockVisible={isDocked && leading.visible}
          closeGesture={closeGesture}
        >
          <ResizableDockFrame
            width={leading.width}
            docked={isDocked}
            dragging={isDragging}
            dragWidth={dragWidth}
          >
            <View
              style={railSnapped ? [sidebarSurfaceStyle, styles.snappedAway] : sidebarSurfaceStyle}
            >
              {isCompactLayout ? (
                // The phone navigation opens Usage, as the desktop footer does under its own root.
                <UsageSidebarRoot>
                  <ThemedMobileSidebarContent
                    uniProps={themeMapping}
                    active={active}
                    closeSidebar={closeSidebar}
                    closeGestureRef={closeGestureRef}
                    labels={labels}
                    handleOpenProject={handleOpenProject}
                    handleImportSession={openImportSession}
                    handleSettings={handleSettings}
                    handleAddHost={handleAddHost}
                    handleManageHosts={handleManageHosts}
                    handleOpenHostSettings={handleOpenHostSettings}
                  />
                </UsageSidebarRoot>
              ) : (
                <DesktopSidebarContent
                  active={active}
                  closeSidebar={closeSidebar}
                  closeGestureRef={closeGestureRef}
                  closeSidebarLabel={labels.closeSidebar}
                  handleOpenProject={handleOpenProject}
                  handleImportSession={openImportSession}
                  handleAddHost={handleAddHost}
                  handleManageHosts={handleManageHosts}
                  handleOpenHostSettings={handleOpenHostSettings}
                />
              )}

              {leading.resizable ? (
                <SidebarResizeHandle
                  edge="right"
                  gesture={resizeGesture}
                  pressed={resizePressed}
                  testID="left-sidebar-resize-handle"
                />
              ) : null}
            </View>
            {railSnapped && mergesQuickAccess ? (
              <View pointerEvents="none" style={styles.railPreview} testID="sidebar-rail-preview">
                <QuickAccessBar sidebarDocked={false} />
              </View>
            ) : null}
          </ResizableDockFrame>
        </MobilePanelOverlay>
      </RetainedPanelActivity>
      {importSessionSheet}
    </>
  );
});

type SidebarWorkspaceListProps = React.ComponentProps<typeof SidebarWorkspaceList>;

function SidebarSelectionHostConnector({
  active,
  entriesStore,
}: {
  active: boolean;
  entriesStore: SidebarEntriesStore;
}) {
  const selectionMode = useIsSidebarSelectionMode();
  const workspaceEntriesByKey = useSidebarEntriesMap(entriesStore, selectionMode && active);
  return <SidebarSelectionHost active={active} workspaceEntriesByKey={workspaceEntriesByKey} />;
}

function SidebarWorkspaceBody({
  active,
  closeSidebar,
  leading,
  onAddProject,
  onImportSession,
  parentGestureRef,
}: Pick<SidebarWorkspaceListProps, "onAddProject" | "onImportSession" | "parentGestureRef"> & {
  active: boolean;
  closeSidebar: () => void;
  leading: ReactNode;
}) {
  const hasActiveHostFilter = useSidebarViewStore((state) => state.hostFilters.length > 0);
  const { entriesStore, isInitialLoad } = useSidebarListMeta();

  const showSkeleton = isInitialLoad && !hasActiveHostFilter;

  return (
    <SidebarViewSlot dismiss={closeSidebar}>
      <SidebarToastRegion active={active}>
        <SharedSidebarSection />
        {showSkeleton ? (
          <>
            {leading}
            <SidebarToastStage>
              <SidebarAgentListSkeleton />
            </SidebarToastStage>
          </>
        ) : (
          <SidebarWorkspaceList
            listHeaderComponent={leading}
            onAddProject={onAddProject}
            onImportSession={onImportSession}
            parentGestureRef={parentGestureRef}
            onBeforeCreateNavigate={closeSidebar}
            dragGestureHostActive={active}
          />
        )}
        <SidebarSelectionHostConnector active={active} entriesStore={entriesStore} />
      </SidebarToastRegion>
    </SidebarViewSlot>
  );
}

interface SidebarContentProps {
  active: boolean;
  closeSidebar: () => void;
  closeGestureRef: SidebarWorkspaceListProps["parentGestureRef"];
  handleOpenProject: () => void;
  handleImportSession: () => void;
}

// A plain object: BlurTargetView is expo-blur's own View, which drops Unistyles styles on web,
// and without these the project list grows to its content and cannot scroll.
const SIDEBAR_CONTENT_STYLE = { flex: 1, minHeight: 0 } as const;

function MobileSidebarContent({
  theme,
  active,
  closeSidebar,
  closeGestureRef,
  labels,
  handleOpenProject,
  handleImportSession,
  handleSettings,
  handleAddHost,
  handleManageHosts,
  handleOpenHostSettings,
}: SidebarContentProps & {
  theme?: Theme;
  labels: SidebarLabels;
  handleSettings: () => void;
  handleAddHost: () => void;
  handleManageHosts: () => void;
  handleOpenHostSettings: (serverId: string) => void;
}) {
  const viewport = useViewportSnapshot();
  const blurTarget = useRef<View>(null);
  const hosts = useMemo<SidebarIconHostActions>(
    () => ({
      onAddHost: handleAddHost,
      onManageHosts: handleManageHosts,
      onOpenHostSettings: handleOpenHostSettings,
    }),
    [handleAddHost, handleManageHosts, handleOpenHostSettings],
  );
  const gutter = viewport.width <= 360 ? 16 : 20;
  const canvasWidth = Math.max(
    0,
    viewport.width - gutter * 2 - viewport.safeArea.left - viewport.safeArea.right,
  );
  const canvasStyle = useMemo(() => [styles.mobileCanvas, { width: canvasWidth }], [canvasWidth]);
  // withUnistyles supplies the theme from the first render.
  if (!theme) return null;

  return (
    <View style={canvasStyle} pointerEvents="auto">
      <WindowChromeSafeArea placement="below" />
      <MobileSidebarNavigation
        theme={theme}
        closeSidebar={closeSidebar}
        target={blurTarget}
        handleOpenProject={handleOpenProject}
      />
      <BlurTargetView ref={blurTarget} style={SIDEBAR_CONTENT_STYLE}>
        <SidebarListBottomInsetsProvider insets={MOBILE_DOCK_INSETS}>
          <SidebarWorkspaceBody
            active={active}
            closeSidebar={closeSidebar}
            leading={mobileWorkspacesSectionHeaderElement}
            onAddProject={handleOpenProject}
            onImportSession={handleImportSession}
            parentGestureRef={closeGestureRef}
          />
        </SidebarListBottomInsetsProvider>
      </BlurTargetView>
      <MobileSidebarDock
        theme={theme}
        closeSidebar={closeSidebar}
        handleSettings={handleSettings}
        settingsLabel={labels.settings}
        target={blurTarget}
        handleOpenProject={handleOpenProject}
        handleImportSession={handleImportSession}
        hosts={hosts}
      />
    </View>
  );
}

const ThemedMobileSidebarContent = withUnistyles(MobileSidebarContent);
const themeMapping = (theme: Theme) => ({ theme });

function DesktopSidebarContent({
  active,
  closeSidebar,
  closeGestureRef,
  closeSidebarLabel,
  handleOpenProject,
  handleImportSession,
  handleAddHost,
  handleManageHosts,
  handleOpenHostSettings,
}: SidebarContentProps & {
  closeSidebarLabel: string;
  handleAddHost: () => void;
  handleManageHosts: () => void;
  handleOpenHostSettings: (serverId: string) => void;
}) {
  const ownsTopLeft = useOwnsWindowChromeCorner("top-left");
  const desktopCloseButton = useDesktopSidebarCloseButton(closeSidebarLabel);
  // Beside left window controls the app shell draws the sidebar toggle, so the sidebar draws none.
  const hasTopLeftWindowControls = useHasWindowChromeObstruction("top-left");
  const inTopBand = useTopBand() !== null;
  // Windows and Linux draw their window controls top-right, so the sidebar has no chrome
  // row there. The strip above New Chat is then its window drag surface.
  const showsChromeRow = ownsTopLeft || Boolean(DEV_BUILD_LABEL);
  const showsDragStrip = !showsChromeRow && !inTopBand;
  const mergesQuickAccess = useLeadingRegionLayout().mergesQuickAccess;
  const searchShown = useSidebarSearchShown();
  const search = searchShown ? <SidebarSearchButton /> : null;
  // With the toggle drawn top-left by the app shell, Search sits at the far end of that line.
  const searchInChromeRow = hasTopLeftWindowControls && showsChromeRow;
  const hosts = useMemo<SidebarIconHostActions>(
    () => ({
      onAddHost: handleAddHost,
      onManageHosts: handleManageHosts,
      onOpenHostSettings: handleOpenHostSettings,
    }),
    [handleAddHost, handleManageHosts, handleOpenHostSettings],
  );
  return (
    <>
      <View style={styles.sidebarDragArea}>
        {showsChromeRow ? (
          <TitlebarDragSurface style={styles.desktopChromeRow}>
            {DEV_BUILD_LABEL ? (
              <View
                pointerEvents="none"
                style={styles.devBuildBadge}
                testID="dev-build-label"
                accessibilityLabel={`Development build: ${DEV_BUILD_LABEL}`}
              >
                <ThemedGitBranch size={12} uniProps={accentForegroundColorMapping} />
                <Text numberOfLines={1} ellipsizeMode="tail" style={styles.devBuildBadgeText}>
                  {DEV_BUILD_LABEL}
                </Text>
              </View>
            ) : null}
            {searchInChromeRow ? search : null}
          </TitlebarDragSurface>
        ) : null}
        {showsDragStrip ? (
          <TitlebarDragSurface style={styles.desktopDragStrip} testID="sidebar-nav-drag-strip" />
        ) : null}
      </View>
      <NewChatRow
        searchControl={searchInChromeRow ? null : search}
        collapseControl={hasTopLeftWindowControls ? null : desktopCloseButton}
        onBeforeNavigate={closeSidebar}
      />

      <View style={styles.workspaceRoom}>
        <SidebarWorkspaceBody
          active={active}
          closeSidebar={closeSidebar}
          leading={projectsSectionHeaderElement}
          onAddProject={handleOpenProject}
          onImportSession={handleImportSession}
          parentGestureRef={closeGestureRef}
        />
      </View>

      <SidebarCliUpdateNotice />
      <SidebarCalloutSlot />

      <DesktopSidebarFooter
        onBeforeNavigate={closeSidebar}
        mergesQuickAccess={mergesQuickAccess}
        hosts={hosts}
      />
    </>
  );
}

/** A row for each built-in item of the footer. */
const FOOTER_BUILTIN_ROWS: Record<BuiltinSidebarItemId<"footer">, typeof UsageSidebarItem> = {
  usage: UsageSidebarItem,
};

/**
 * The wide sidebar's footer: the Usage summary and plugin rows when there are any, then the bottom
 * row of icons. Archived is in the Projects header.
 */
export function DesktopSidebarFooter({
  onBeforeNavigate,
  mergesQuickAccess = false,
  hosts,
}: {
  onBeforeNavigate: () => void;
  /** The Quick Access Bar is not drawn, so the row holds its destinations too. */
  mergesQuickAccess?: boolean;
  hosts: SidebarIconHostActions;
}) {
  const { arrangement } = useSidebarArrangement("wide");
  // Plugin icons are on the bottom row; everything else keeps its own line above it.
  const rows = shownSidebarItems(arrangement.footer).filter(
    (item) => !(item.kind === "plugin" && item.group.presentation === "icon"),
  );
  return (
    <UsageSidebarRoot>
      <View testID="sidebar-footer" style={styles.footer}>
        <ComputerStatsSidebarRow />
        <ReplyCostsSidebarRow />
        <SidebarFooterRows visibleItems={rows} onBeforeNavigate={onBeforeNavigate} />
        <SidebarIconRow
          besideBar={!mergesQuickAccess}
          onBeforeNavigate={onBeforeNavigate}
          hosts={hosts}
        />
      </View>
    </UsageSidebarRoot>
  );
}

/**
 * The footer rows in the user's `sidebarFooterItems` order: the Usage item and plugin rows. Each
 * row the user keeps on is there from the first frame, whatever its data.
 */
function SidebarFooterRows({
  visibleItems,
  onBeforeNavigate,
}: {
  visibleItems: readonly SidebarNavItem<"footer">[];
  onBeforeNavigate?: () => void;
}) {
  const rowsRef = useRef<View | null>(null);
  if (visibleItems.length === 0) return null;
  return (
    <>
      <SidebarSeparator testID="sidebar-footer-separator" />
      <View ref={rowsRef} collapsable={false} style={styles.footerRows}>
        {visibleItems.map((item) => {
          if (item.kind === "plugin") {
            return (
              <PluginSidebarItem
                key={item.key}
                group={item.group}
                section="footer"
                fallbackAnchorRef={rowsRef}
                onBeforeNavigate={onBeforeNavigate}
              />
            );
          }
          const Row = FOOTER_BUILTIN_ROWS[item.id];
          return <Row key={item.key} />;
        })}
      </View>
    </>
  );
}

function SectionHeaderActions({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  // The Projects header replaces the list's Workspaces header, so it carries the Display menu.
  return (
    <View style={styles.workspacesSectionActions}>
      <DisplayMenuAction inRow />
      <SidebarArchivedButton onBeforeNavigate={onBeforeNavigate} />
      <SidebarAddProjectButton />
    </View>
  );
}

function MobileWorkspacesSectionHeader() {
  const { t } = useTranslation();
  const view = useLibraryView((state) => state.view);
  const setView = useLibraryView((state) => state.setView);
  const openLibrary = useCallback(() => setView("library"), [setView]);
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
          {/* The phone lists the projects under one plain Projects label. */}
          <Text style={styles.libraryViewTextMobile}>{t("library.projectsHeading")}</Text>
        </Pressable>
      </View>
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
      <SectionHeaderActions onBeforeNavigate={closeSidebar} />
    </View>
  );
}

// Stable elements so the sidebar list's `listHeaderComponent` prop keeps identity across renders
// (neither header takes props).
const projectsSectionHeaderElement = <ProjectsSectionHeader />;
const mobileWorkspacesSectionHeaderElement = <MobileWorkspacesSectionHeader />;

const styles = StyleSheet.create((theme) => ({
  // Hidden, not unmounted: the resize handle inside still owns the drag.
  snappedAway: { opacity: 0 },
  railPreview: { position: "absolute", top: 0, bottom: 0, left: 0, flexDirection: "row" },
  // A short window keeps room for the list's heading, one project and one workspace.
  workspaceRoom: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 136,
    minHeight: 0,
  },
  mobileSurface: {
    flex: 1,
    minHeight: 0,
    backgroundColor: theme.colors.surface0,
  },
  mobileCanvas: {
    flex: 1,
    minHeight: 0,
    alignSelf: "center",
    maxWidth: 620,
  },
  sidebarSurface: (hasRightBorder: boolean) => ({
    flex: 1,
    minHeight: 0,
    borderRightWidth: hasRightBorder ? 1 : 0,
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
  },
  desktopDragStrip: {
    position: "relative",
    height: theme.spacing[2],
  },
  devBuildBadge: {
    maxWidth: "45%",
    marginRight: theme.spacing[2],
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
  // The phone's section label shares the row type size.
  libraryViewTextMobile: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  // With no Usage or plugin rows the footer is only the sidebar's bottom inset.
  footer: { minHeight: theme.spacing[2] },
  // Usage and plugin rows, spaced like the header nav rows.
  footerRows: {
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    gap: 2,
  },
}));
