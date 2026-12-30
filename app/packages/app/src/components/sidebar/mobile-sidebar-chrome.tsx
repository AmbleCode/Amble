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
  type LayoutChangeEvent,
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
import ChevronUp from "lucide-react-native/icons/chevron-up";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import FolderPlus from "lucide-react-native/icons/folder-plus";
import House from "lucide-react-native/icons/house";
import Import from "lucide-react-native/icons/import";
import Plus from "lucide-react-native/icons/plus";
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
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { useSidebarNavItems } from "@/sidebar-nav";
import { UsageSidebarItem } from "@/usage/sidebar-item";
import { useUsageInSidebar } from "@/usage/in-sidebar";
import { hexColorWithAlpha } from "@/utils/color";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { SidebarDisplayPreferencesMenu } from "./display-preferences/menu";
import { SidebarHelpMenuItems } from "./sidebar-help-menu";
import { RecentProjectsHold } from "./phone/recent-projects-hold";
import { useSidebarNavActions } from "./use-sidebar-nav-actions";
import { IconLongPressContext } from "./sidebar-footer-icon-button";
import { useSidebarSearchShown } from "./sidebar-search-button";
import { ReorderIconsSheet } from "./icon-row/reorder-sheet";
import { SortableIcons } from "./icon-row/sortable";
import { useSidebarIconEntries, type SidebarIconHostActions } from "./icon-row/use-icon-entries";
import { useOrderedEntries } from "./icon-row/use-ordered-entries";
import { splitSidebarIconRow } from "@/sidebar-nav/icon-order";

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
const selectedRow = { selected: true };
const unselectedRow = { selected: false };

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
  fill = false,
  children,
  reduceTransparency,
  target,
  theme,
}: {
  accent?: boolean;
  /** Takes the width the line has left. */
  fill?: boolean;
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
    <View style={[styles.pillShadow, fill && styles.pillFill]}>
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
  target: RefObject<View | null>;
}

/** Each icon of the dock keeps a finger-sized target. */
const DOCK_SLOT = 44;

/**
 * The phone sidebar's bottom line: the destinations as icons in the person's order, the caret with
 * the rest, Settings at the end of the line, and New.
 */
export function MobileSidebarDock({
  closeSidebar,
  handleSettings,
  settingsLabel,
  target,
  theme,
  handleOpenProject,
  handleImportSession,
  hosts,
}: ChromeProps & {
  handleSettings: () => void;
  settingsLabel: string;
  handleOpenProject: () => void;
  handleImportSession: () => void;
  hosts: SidebarIconHostActions;
}) {
  const { t } = useTranslation();
  const actions = useSidebarNavActions();
  const { items } = useSidebarNavItems("header");
  const { items: footerItems } = useSidebarNavItems("footer");
  const { reduceMotion, reduceTransparency } = useAccessibilityPreferences();
  // A plugin's popover lands here once the sheet holding its row has gone.
  const anchorRef = useRef<View | null>(null);
  const entries = useSidebarIconEntries({
    place: "phone",
    anchorRef,
    onBeforeNavigate: closeSidebar,
    hosts,
  });
  const { ordered, move, reordering, startReordering, stopReordering } = useOrderedEntries(entries);
  const [width, setWidth] = useState(0);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  // Items that cannot be one icon are rows of the More sheet.
  const icons = ordered.filter((entry) => !entry.row);
  const [moreOpen, setMoreOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const split = splitSidebarIconRow({
    width,
    slot: DOCK_SLOT,
    icons: icons.length,
    fixed: 1,
    help: false,
    // The sheet also holds what has no icon, so the caret always shows.
    alwaysOverflow: true,
  });
  const inline = icons.slice(0, split.inline);
  const shownInline = new Set(inline.map((entry) => entry.key));
  const overflow = ordered.filter((entry) => !shownInline.has(entry.key));
  const showNew = items.some((item) => item.key === "new-workspace" && item.visible);
  const newWorkspace = actions["new-workspace"];
  const openNew = useCallback(() => {
    closeSidebar();
    newWorkspace.onPress();
  }, [closeSidebar, newWorkspace]);
  const iconStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      styles.dockButton,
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
  const openMore = useCallback(() => setMoreOpen(true), []);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  const openDisplay = useCallback(() => setDisplayOpen(true), []);
  const leave = useCallback(
    (action: () => void) => {
      closeSidebar();
      action();
    },
    [closeSidebar],
  );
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
      preferences: <Settings2 size={18} color={muted} />,
      add: <Plus size={18} color={muted} />,
      importSession: <Import size={18} color={muted} />,
      account: <UserRound size={18} color={muted} />,
      help: <CircleHelp size={18} color={muted} />,
      reorder: <ChevronUp size={18} color={muted} />,
    }),
    [closeMore, muted, t, theme.colors.foreground],
  );
  const moreLabel = t("sidebar.mobile.more", { defaultValue: "More" });
  const helpLabel = t("sidebar.help.trigger");
  const pages = useMemo(
    () => [
      ...overflow.flatMap((entry) => entry.page ?? []),
      { id: "help", title: helpLabel, content: <SidebarHelpMenuItems /> },
    ],
    [helpLabel, overflow],
  );
  const byKey = new Map(inline.map((entry) => [entry.key, entry]));
  const renderDockIcon = (key: string) => (
    <View key={key} style={styles.dockSlot}>
      {byKey.get(key)?.button}
    </View>
  );
  return (
    <View pointerEvents="box-none" style={styles.dock}>
      <View ref={anchorRef} collapsable={false} style={styles.dockRow}>
        <GlassPill theme={theme} target={target} reduceTransparency={reduceTransparency} fill>
          <View style={styles.dockLine} onLayout={measure} testID="sidebar-icon-row">
            <IconLongPressContext.Provider value={startReordering}>
              <View style={styles.dockIcons}>
                <SortableIcons
                  keys={inline.map((entry) => entry.key)}
                  onMove={move}
                  renderIcon={renderDockIcon}
                />
              </View>
            </IconLongPressContext.Provider>
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={moreLabel}
              testID="sidebar-more"
              onPress={openMore}
              style={iconStyle}
              highlightStyle={styles.pillPressed}
            >
              <ChevronUp size={21} color={theme.colors.foreground} />
            </PressHighlight>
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
          </View>
        </GlassPill>
      </View>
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
      <MenuRoot compactMode="sheet" open={moreOpen} onOpenChange={setMoreOpen}>
        <MenuSurface
          sheetTitle={moreLabel}
          sheetBackgroundComponent={sheetBackground}
          sheetTrailing={controls.close}
          pages={pages}
          scrollable
          testID="sidebar-mobile-more"
        >
          {overflow.map((entry) => entry.menu)}
          <MenuLabel>{t("sidebar.mobile.manage", { defaultValue: "Manage" })}</MenuLabel>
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
          {footerItems.map((item) =>
            item.kind === "plugin" &&
            item.visible &&
            !(item.group.kind === "footer" && item.group.presentation === "icon") ? (
              <PluginSidebarItem
                key={item.key}
                group={item.group}
                section="footer"
                fallbackAnchorRef={anchorRef}
                onBeforeNavigate={closeSidebar}
              />
            ) : null,
          )}
          <MenuItem testID="sidebar-account" leading={controls.account} onSelect={openAccount}>
            {t("settings.sections.account")}
          </MenuItem>
          <MenuSubTrigger id="help" testID="sidebar-help" leading={controls.help}>
            {helpLabel}
          </MenuSubTrigger>
          <MenuItem testID="sidebar-reorder" leading={controls.reorder} onSelect={startReordering}>
            {t("quickAccess.reorderIcons")}
          </MenuItem>
        </MenuSurface>
      </MenuRoot>
      <SidebarDisplayPreferencesMenu
        open={displayOpen}
        onOpenChange={setDisplayOpen}
        showTrigger={false}
      />
      <ReorderIconsSheet
        visible={reordering}
        items={icons}
        onMove={move}
        onClose={stopReordering}
      />
    </View>
  );
}

/** The phone sidebar's top: Home with Search and the list's controls, and the Usage summary. */
export function MobileSidebarNavigation({
  closeSidebar,
  target,
  theme,
  handleOpenProject,
}: ChromeProps & { handleOpenProject: () => void }) {
  const { t } = useTranslation();
  const [displayOpen, setDisplayOpen] = useState(false);
  const { reduceTransparency } = useAccessibilityPreferences();
  const actions = useSidebarNavActions();
  const searchShown = useSidebarSearchShown();
  const { inSidebar: showUsage } = useUsageInSidebar();
  const newWorkspace = actions["new-workspace"];
  const search = actions.search;
  const SearchIcon = search.icon;
  // Home opens New Chat, as the Quick Access Bar's Home does.
  const openHome = useCallback(() => {
    closeSidebar();
    newWorkspace.onPress();
  }, [closeSidebar, newWorkspace]);
  const openDisplay = useCallback(() => setDisplayOpen(true), []);
  return (
    <View
      style={styles.navigation}
      role="navigation"
      accessibilityLabel={t("sidebar.actions.navigation")}
    >
      <View style={styles.firstRow}>
        <PressHighlight
          accessibilityRole="button"
          accessibilityState={newWorkspace.isActive ? selectedRow : unselectedRow}
          testID="sidebar-home"
          onPress={openHome}
          style={styles.primaryRow}
          highlightStyle={styles.rowPressed}
        >
          <House size={24} color={theme.colors.foreground} />
          <Text style={styles.primaryLabel}>{t("quickAccess.home")}</Text>
        </PressHighlight>
        <GlassPill theme={theme} target={target} reduceTransparency={reduceTransparency}>
          {searchShown ? (
            // Search opens over the current screen, so cancelling it returns to the open sidebar.
            <PressHighlight
              accessibilityRole="button"
              accessibilityLabel={search.label}
              testID={search.testID}
              onPress={search.onPress}
              style={styles.iconButton}
              highlightStyle={styles.pillPressed}
            >
              <SearchIcon size={21} color={theme.colors.foreground} />
            </PressHighlight>
          ) : null}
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
      {/* The Usage summary strip sits under the top line. */}
      {showUsage ? (
        <View style={styles.usageStrip}>
          <UsageSidebarItem />
        </View>
      ) : null}
      <SidebarDisplayPreferencesMenu
        open={displayOpen}
        onOpenChange={setDisplayOpen}
        showTrigger={false}
      />
    </View>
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
  pillFill: { flexGrow: 1 },
  dockRow: { flex: 1, minWidth: 0 },
  dockLine: { flex: 1, flexDirection: "row", alignItems: "center" },
  dockIcons: { flex: 1, flexDirection: "row", alignItems: "center", overflow: "hidden" },
  dockSlot: {
    width: DOCK_SLOT,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  dockButton: {
    width: DOCK_SLOT,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 32,
  },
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
