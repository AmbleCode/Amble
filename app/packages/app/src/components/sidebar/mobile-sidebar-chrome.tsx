// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet as NativeStyleSheet,
  type PressableStateCallbackType,
  useColorScheme,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from "expo-glass-effect";
import type { BottomSheetBackgroundProps } from "@gorhom/bottom-sheet";
import { router } from "expo-router";
import Archive from "lucide-react-native/icons/archive";
import CircleGauge from "lucide-react-native/icons/circle-gauge";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import House from "lucide-react-native/icons/house";
import Import from "lucide-react-native/icons/import";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import Server from "lucide-react-native/icons/server";
import Settings from "lucide-react-native/icons/settings";
import Settings2 from "lucide-react-native/icons/settings-2";
import UserRound from "lucide-react-native/icons/user-round";
import X from "lucide-react-native/icons/x";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { MenuItem, MenuLabel, MenuRoot, MenuSubTrigger, MenuSurface } from "@/components/ui/menu";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";
import { useActivityCounts } from "@/features/navigation/activity/hooks";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { useSidebarNavItems } from "@/sidebar-nav";
import { UsageSidebarItem, useOpenSidebarUsage } from "@/usage/sidebar-item";
import { useUsageInSidebar } from "@/usage/in-sidebar";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { hexColorWithAlpha } from "@/utils/color";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { SidebarDisplayPreferencesMenu } from "./display-preferences/menu";
import { SidebarHelpMenuItems } from "./sidebar-help-menu";
import { RecentProjectsHold } from "./phone/recent-projects-hold";
import { HostsPage } from "./sidebar-footer-overflow-menu";
import { useSharedAppsNavState } from "./use-shared-apps-nav";
import { useSidebarNavActions, type SidebarNavAction } from "./use-sidebar-nav-actions";

const DOCK_BOTTOM = 12;
export const MOBILE_SIDEBAR_DOCK_CLEARANCE = 82;

function useAccessibilityPreferences() {
  const [reduceTransparency, setReduceTransparency] = useState(Platform.OS === "ios");
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    if (Platform.OS === "web") {
      const transparency = window.matchMedia("(prefers-reduced-transparency: reduce)");
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const update = () => {
        setReduceTransparency(transparency.matches);
        setReduceMotion(motion.matches);
      };
      update();
      transparency.addEventListener("change", update);
      motion.addEventListener("change", update);
      return () => {
        transparency.removeEventListener("change", update);
        motion.removeEventListener("change", update);
      };
    }
    let active = true;
    const motion = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      return active && setReduceMotion(value);
    });
    const transparency =
      Platform.OS === "ios"
        ? AccessibilityInfo.addEventListener("reduceTransparencyChanged", setReduceTransparency)
        : undefined;
    if (transparency) {
      void AccessibilityInfo.isReduceTransparencyEnabled().then((value) => {
        return active && setReduceTransparency(value);
      });
    }
    return () => {
      active = false;
      motion.remove();
      transparency?.remove();
    };
  }, []);
  return { reduceMotion, reduceTransparency };
}

const webPillBlur = { backdropFilter: "blur(18px) saturate(1.35)" } as ViewStyle;
const webSheetBlur = { backdropFilter: "blur(20px) saturate(1.35)" } as ViewStyle;
const selectedBot = { selected: true };
const unselectedBot = { selected: false };

function resolvePillMaterial(reduced: boolean) {
  if (reduced) return "solid";
  if (Platform.OS === "web") return "web";
  if (Platform.OS === "ios") {
    return isGlassEffectAPIAvailable() && isLiquidGlassAvailable() ? "glass" : "blur";
  }
  if (Platform.OS === "android" && Number(Platform.Version) >= 31) return "blur";
  return "solid";
}

/** The floating rails: a lighter, outlined pill so they read against the page. */
function GlassPill({
  accent = false,
  children,
  reduceTransparency,
  target,
  theme,
}: {
  accent?: boolean;
  children: ReactNode;
  reduceTransparency: boolean;
  theme: Theme;
  target: RefObject<View | null>;
}) {
  const dark = useColorScheme() === "dark";
  const panelActive = useRetainedPanelActive();
  const solidColor = accent ? theme.colors.accent : theme.colors.surface2;
  const tint = hexColorWithAlpha(solidColor, accent ? 0.96 : 0.94);
  const material = resolvePillMaterial(reduceTransparency);
  const usesGlassBackdrop = material === "glass" && panelActive;
  const tintStyle = useMemo(
    () => [
      NativeStyleSheet.absoluteFill,
      { backgroundColor: material === "solid" ? solidColor : tint },
      material === "web" && webPillBlur,
    ],
    [material, solidColor, tint],
  );
  let backdrop: ReactNode = null;
  if (usesGlassBackdrop) {
    backdrop = (
      <GlassView
        pointerEvents="none"
        style={NativeStyleSheet.absoluteFill}
        tintColor={tint}
        isInteractive
      />
    );
  } else if (material === "blur") {
    backdrop = (
      <BlurView
        pointerEvents="none"
        style={NativeStyleSheet.absoluteFill}
        tint={dark ? "dark" : "light"}
        intensity={35}
        blurTarget={target}
        blurMethod="dimezisBlurViewSdk31Plus"
      />
    );
  }
  return (
    <View style={styles.pillShadow}>
      <View style={[styles.pillClip, !accent && styles.pillOutline]}>
        {/* Keep the pill's fill beneath a GlassView so it still paints while the retained
            sidebar is hidden or sliding in, before the native effect can install. */}
        {material === "glass" ? <View pointerEvents="none" style={tintStyle} /> : null}
        {backdrop}
        {material === "glass" ? null : <View pointerEvents="none" style={tintStyle} />}
        <View style={styles.pillContents}>{children}</View>
      </View>
    </View>
  );
}

interface ChromeProps {
  theme: Theme;
  closeSidebar: () => void;
  handleSettings: () => void;
  settingsLabel: string;
  target: RefObject<View | null>;
}

export function MobileSidebarDock({
  closeSidebar,
  handleSettings,
  settingsLabel,
  target,
  theme,
  onOpenMore,
}: ChromeProps & { onOpenMore: () => void }) {
  const { t } = useTranslation();
  const actions = useSidebarNavActions();
  const { items } = useSidebarNavItems("header");
  const { reduceMotion, reduceTransparency } = useAccessibilityPreferences();
  const showNew = items.some((item) => item.key === "new-workspace" && item.visible);
  const showSearch = items.some((item) => item.key === "search" && item.visible);
  const SearchIcon = actions.search.icon;
  const search = actions.search;
  const newWorkspace = actions["new-workspace"];
  // Search opens over the current screen, so canceling it returns to the open sidebar.
  const openSearch = search.onPress;
  const openNew = useCallback(() => {
    closeSidebar();
    newWorkspace.onPress();
  }, [closeSidebar, newWorkspace]);
  const iconStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.iconButton,
      pressed && !reduceMotion && styles.pillCompressed,
    ],
    [reduceMotion],
  );
  const newStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.newButton,
      pressed && !reduceMotion && styles.pillCompressed,
    ],
    [reduceMotion],
  );
  return (
    <View pointerEvents="box-none" style={styles.dock}>
      <GlassPill theme={theme} target={target} reduceTransparency={reduceTransparency}>
        {showSearch && (
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={actions.search.label}
            testID={actions.search.testID}
            onPress={openSearch}
            style={iconStyle}
            highlightStyle={styles.pillPressed}
          >
            <SearchIcon size={21} color={theme.colors.foreground} />
          </PressHighlight>
        )}
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={settingsLabel}
          testID="sidebar-settings"
          onPress={handleSettings}
          style={iconStyle}
          highlightStyle={styles.pillPressed}
        >
          <Settings size={21} color={theme.colors.foreground} />
        </PressHighlight>
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("sidebar.mobile.more", { defaultValue: "More" })}
          testID="sidebar-more"
          onPress={onOpenMore}
          style={iconStyle}
          highlightStyle={styles.pillPressed}
        >
          <MoreHorizontal size={21} color={theme.colors.foreground} />
        </PressHighlight>
      </GlassPill>
      {showNew && (
        <RecentProjectsHold onBeforeNavigate={closeSidebar}>
          {(onLongPress) => (
            <GlassPill accent theme={theme} target={target} reduceTransparency={reduceTransparency}>
              <PressHighlight
                accessibilityRole="button"
                accessibilityLabel={actions["new-workspace"].label}
                testID={actions["new-workspace"].testID}
                onPress={openNew}
                onLongPress={onLongPress}
                style={newStyle}
                highlightStyle={styles.pillPressed}
              >
                <Plus size={21} color={theme.colors.accentForeground} />
                <Text style={styles.newLabel}>
                  {t("sidebar.mobile.new", { defaultValue: "New" })}
                </Text>
              </PressHighlight>
            </GlassPill>
          )}
        </RecentProjectsHold>
      )}
    </View>
  );
}

export function MobileSidebarNavigation({
  closeSidebar,
  target,
  theme,
  handleOpenProject,
  handleImportSession,
  handleAddHost,
  handleManageHosts,
  handleOpenHostSettings,
  hostsLabel,
  moreOpen,
  onMoreOpenChange: setMoreOpen,
}: Pick<ChromeProps, "closeSidebar" | "target" | "theme"> & {
  /** The dock's More button opens this sheet, so the parent holds the state. */
  moreOpen: boolean;
  onMoreOpenChange: (open: boolean) => void;
  handleOpenProject: () => void;
  handleImportSession: () => void;
  handleAddHost: () => void;
  handleManageHosts: () => void;
  handleOpenHostSettings: (serverId: string) => void;
  hostsLabel: string;
}) {
  const { t } = useTranslation();
  // A plugin row's popover lands here once the More sheet holding the row has gone.
  const navigationRef = useRef<View | null>(null);
  const [displayOpen, setDisplayOpen] = useState(false);
  const { reduceTransparency } = useAccessibilityPreferences();
  const { items } = useSidebarNavItems("header");
  const { items: footerItems } = useSidebarNavItems("footer");
  const actions = useSidebarNavActions();
  const sharedApps = useSharedAppsNavState();
  const counts = useActivityCounts();
  const openUsage = useOpenSidebarUsage();
  const { inSidebar: showUsage } = useUsageInSidebar();
  const bots = actions.dots;
  const BotsIcon = bots.icon;
  const newWorkspace = actions["new-workspace"];
  const homeLabel = t("quickAccess.home");
  const moreLabel = t("sidebar.mobile.more", { defaultValue: "More" });
  const helpLabel = t("sidebar.help.trigger");
  const pages = useMemo(
    () => [
      {
        id: "computers",
        title: hostsLabel,
        content: (
          <HostsPage
            onAddHost={handleAddHost}
            onManageHosts={handleManageHosts}
            onOpenHostSettings={handleOpenHostSettings}
          />
        ),
      },
      { id: "help", title: helpLabel, content: <SidebarHelpMenuItems /> },
    ],
    [handleAddHost, handleManageHosts, handleOpenHostSettings, helpLabel, hostsLabel],
  );
  const visibleBots = items.some((item) => item.key === "dots" && item.visible);
  const leave = useCallback(
    (action: () => void) => {
      closeSidebar();
      action();
    },
    [closeSidebar],
  );
  // Home opens New Chat, as the Quick Access Bar's Home does; Bots keeps its own destination.
  const openHome = useCallback(() => leave(newWorkspace.onPress), [leave, newWorkspace]);
  const openBots = useCallback(() => leave(bots.onPress), [bots, leave]);

  const openDisplay = useCallback(() => setDisplayOpen(true), []);
  const openArchived = useCallback(
    () =>
      leave(() =>
        useKeyboardShortcutsStore.getState().setCommandCenterOpen(true, { tab: "archived" }),
      ),
    [leave],
  );
  const closeMore = useCallback(() => setMoreOpen(false), [setMoreOpen]);
  const openAccount = useCallback(
    () => leave(() => router.push(buildSettingsSectionRoute("account"))),
    [leave],
  );
  const sheetBackground = useMemo(
    () =>
      function SidebarMoreBackground(props: BottomSheetBackgroundProps) {
        return <MobileMoreBackground {...props} theme={theme} />;
      },
    [theme],
  );
  const muted = theme.colors.foregroundMuted;
  const controls = useMemo(
    () => ({
      close: (
        <PressHighlight
          accessibilityRole="button"
          accessibilityLabel={t("common.actions.close")}
          onPress={closeMore}
          style={styles.iconButton}
          highlightStyle={styles.pillPressed}
        >
          <X size={21} color={theme.colors.foreground} />
        </PressHighlight>
      ),
      computers: <Server size={18} color={muted} />,
      preferences: <Settings2 size={18} color={muted} />,
      add: <Plus size={18} color={muted} />,
      importSession: <Import size={18} color={muted} />,
      usage: <CircleGauge size={18} color={muted} />,
      archived: <Archive size={18} color={muted} />,
      account: <UserRound size={18} color={muted} />,
      help: <CircleHelp size={18} color={muted} />,
    }),
    [closeMore, muted, t, theme.colors.foreground],
  );
  return (
    <View
      ref={navigationRef}
      collapsable={false}
      style={styles.navigation}
      role="navigation"
      accessibilityLabel={t("sidebar.actions.navigation")}
    >
      <View style={styles.firstRow}>
        <PressHighlight
          accessibilityRole="button"
          accessibilityState={newWorkspace.isActive ? selectedBot : unselectedBot}
          testID="sidebar-home"
          onPress={openHome}
          style={styles.primaryRow}
          highlightStyle={styles.rowPressed}
        >
          <House size={24} color={theme.colors.foreground} />
          <Text style={styles.primaryLabel}>{homeLabel}</Text>
        </PressHighlight>
        <GlassPill theme={theme} target={target} reduceTransparency={reduceTransparency}>
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.display.trigger")}
            testID="sidebar-display-preferences-menu"
            onPress={openDisplay}
            style={styles.iconButton}
            highlightStyle={styles.pillPressed}
          >
            <Settings2 size={21} color={theme.colors.foreground} />
          </PressHighlight>
          <PressHighlight
            accessibilityRole="button"
            accessibilityLabel={t("sidebar.actions.addProject")}
            testID="sidebar-add-project"
            onPress={handleOpenProject}
            style={styles.iconButton}
            highlightStyle={styles.pillPressed}
          >
            <FolderPlus size={21} color={theme.colors.foreground} />
          </PressHighlight>
        </GlassPill>
      </View>
      {/* As upstream Paseo's phone sidebar: the Usage summary strip sits under the top line. */}
      {showUsage ? (
        <View style={styles.usageStrip}>
          <UsageSidebarItem />
        </View>
      ) : null}
      {visibleBots ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityState={bots.isActive ? selectedBot : unselectedBot}
          testID={bots.testID}
          onPress={openBots}
          style={styles.primaryRow}
          highlightStyle={styles.rowPressed}
        >
          <BotsIcon size={24} color={theme.colors.foreground} />
          <Text style={styles.primaryLabel}>{bots.label}</Text>
        </PressHighlight>
      ) : null}
      <MenuRoot compactMode="sheet" open={moreOpen} onOpenChange={setMoreOpen}>
        <MenuSurface
          sheetTitle={moreLabel}
          sheetBackgroundComponent={sheetBackground}
          sheetTrailing={controls.close}
          pages={pages}
          scrollable
          testID="sidebar-mobile-more"
        >
          <MenuLabel>
            {t("sidebar.mobile.activity", { defaultValue: "Work and activity" })}
          </MenuLabel>
          {items.map((item) => {
            if (item.kind === "plugin") {
              return item.visible ? (
                <PluginSidebarItem
                  key={item.key}
                  group={item.group}
                  section="header"
                  fallbackAnchorRef={navigationRef}
                  onBeforeNavigate={closeSidebar}
                />
              ) : null;
            }
            if (item.id === "search" || item.id === "new-workspace" || item.id === "dots")
              return null;
            if (!item.visible) return null;
            if (item.id === "shared-apps" && !sharedApps.available) return null;
            return (
              <MoreDestination
                key={item.key}
                action={actions[item.id]}
                count={item.id === "activity" ? counts.total : 0}
                color={muted}
                onNavigate={leave}
              />
            );
          })}
          <MenuLabel>{t("sidebar.mobile.manage", { defaultValue: "Manage" })}</MenuLabel>
          <MenuSubTrigger
            id="computers"
            testID="sidebar-hosts-trigger"
            leading={controls.computers}
          >
            {hostsLabel}
          </MenuSubTrigger>
          <MenuItem
            testID="sidebar-more-display"
            leading={controls.preferences}
            onSelect={openDisplay}
          >
            {t("sidebar.display.heading")}
          </MenuItem>
          <MenuItem
            testID="sidebar-more-add-project"
            leading={controls.add}
            onSelect={handleOpenProject}
          >
            {t("sidebar.actions.addProject")}
          </MenuItem>
          <MenuItem
            testID="sidebar-import-session"
            leading={controls.importSession}
            onSelect={handleImportSession}
          >
            {t("importSession.title")}
          </MenuItem>
          <MenuItem testID="sidebar-archived" leading={controls.archived} onSelect={openArchived}>
            {t("sidebar.archived.title")}
          </MenuItem>
          {footerItems.map((item) =>
            item.kind === "plugin" && item.visible ? (
              <PluginSidebarItem
                key={item.key}
                group={item.group}
                section="footer"
                fallbackAnchorRef={navigationRef}
                onBeforeNavigate={closeSidebar}
              />
            ) : null,
          )}
          <MenuItem testID="sidebar-usage-icon" leading={controls.usage} onSelect={openUsage}>
            {t("sidebar.footer.usage")}
          </MenuItem>
          <MenuItem testID="sidebar-account" leading={controls.account} onSelect={openAccount}>
            {t("settings.sections.account")}
          </MenuItem>
          <MenuSubTrigger id="help" testID="sidebar-help" leading={controls.help}>
            {helpLabel}
          </MenuSubTrigger>
        </MenuSurface>
      </MenuRoot>
      <SidebarDisplayPreferencesMenu
        open={displayOpen}
        onOpenChange={setDisplayOpen}
        showTrigger={false}
      />
    </View>
  );
}

function MoreDestination({
  action,
  count,
  color,
  onNavigate,
}: {
  action: SidebarNavAction;
  count: number;
  color: string;
  onNavigate: (action: () => void) => void;
}) {
  const Icon = action.icon;
  const leading = useMemo(() => <Icon size={18} color={color} />, [Icon, color]);
  const trailing = useMemo(
    () => (count ? <Text style={styles.count}>{count}</Text> : undefined),
    [count],
  );
  const onSelect = useCallback(() => onNavigate(action.onPress), [action, onNavigate]);
  return (
    <MenuItem testID={action.testID} leading={leading} trailing={trailing} onSelect={onSelect}>
      {action.label}
    </MenuItem>
  );
}

function MobileMoreBackground({ style, theme }: BottomSheetBackgroundProps & { theme: Theme }) {
  const dark = useColorScheme() === "dark";
  const { reduceTransparency } = useAccessibilityPreferences();
  const tint = hexColorWithAlpha(theme.colors.surface0, 0.9);
  const material = resolvePillMaterial(reduceTransparency);
  const usesNativeBackdrop = Platform.OS === "ios" && material !== "solid";
  let backgroundColor = theme.colors.surface0;
  if (material === "web") backgroundColor = tint;
  else if (usesNativeBackdrop) backgroundColor = "transparent";
  const backgroundStyle = useMemo(
    () => [style, styles.sheet, { backgroundColor }, material === "web" && webSheetBlur],
    [style, backgroundColor, material],
  );
  let backdrop: ReactNode = null;
  if (material === "glass") {
    backdrop = <GlassView style={NativeStyleSheet.absoluteFill} tintColor={tint} />;
  } else if (usesNativeBackdrop) {
    backdrop = (
      <BlurView
        style={NativeStyleSheet.absoluteFill}
        tint={dark ? "dark" : "light"}
        intensity={55}
      />
    );
  }
  return (
    <View pointerEvents="none" style={backgroundStyle}>
      {backdrop}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  sheet: { borderTopLeftRadius: 30, borderTopRightRadius: 30, overflow: "hidden" },
  navigation: { paddingTop: 8, paddingBottom: 18 },
  usageStrip: { paddingTop: 4, paddingBottom: 4 },
  firstRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  primaryRow: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 6,
    paddingVertical: 8,
    minHeight: 58,
    borderRadius: 12,
  },
  primaryLabel: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: "500",
  },
  rowPressed: { backgroundColor: theme.colors.surfaceSidebarHover },
  count: { color: theme.colors.accent, fontWeight: "600" },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: DOCK_BOTTOM,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  pillShadow: {
    borderRadius: 32,
    boxShadow: "0px 5px 18px rgba(20, 35, 50, 0.2)",
  },
  pillClip: { borderRadius: 32, overflow: "hidden" },
  pillOutline: { borderWidth: 1, borderColor: theme.colors.border },
  pillContents: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.24)",
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 32,
  },
  newButton: {
    minHeight: 52,
    minWidth: 48,
    paddingHorizontal: 16,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    borderRadius: 32,
  },
  newLabel: {
    color: theme.colors.accentForeground,
    fontSize: theme.fontSize.base,
    fontWeight: "600",
  },
  pillPressed: { backgroundColor: "rgba(128,145,163,0.22)" },
  pillCompressed: { transform: [{ scale: 0.95 }] },
}));
