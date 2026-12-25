import { router, usePathname } from "expo-router";
import CircleGauge from "lucide-react-native/icons/circle-gauge";
import House from "lucide-react-native/icons/house";
import { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StyleSheet } from "react-native-unistyles";
import { TitlebarDragRegion } from "@/components/desktop/titlebar-drag-region";
import { SidebarHeaderRow, SidebarRailContext } from "@/components/sidebar/sidebar-header-row";
import {
  useSidebarNavActions,
  type SidebarNavAction,
} from "@/components/sidebar/use-sidebar-nav-actions";
import { useSharedAppsNavState } from "@/components/sidebar/use-shared-apps-nav";
import { useActivityCounts } from "@/features/navigation/activity/hooks";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import {
  builtinSidebarNavLabelKey,
  type BuiltinSidebarNavItem,
  type PluginSidebarNavItem,
} from "@/sidebar-nav/model";
import { useVisibleSidebarNavItems } from "@/sidebar-nav";
import { usePanelStore } from "@/stores/panel-store";
import { useOpenSidebarUsage, useSidebarUsageOpen, UsageSidebarRoot } from "@/usage/sidebar-item";
import { WindowChromeSafeArea } from "@/utils/desktop-window";
import { QuickAccessAccountMenu } from "./account-menu";
import { QuickAccessComputers } from "./computers-button";
import { QUICK_ACCESS_BAR_WIDTH, QUICK_ACCESS_PLUGIN_IDS } from "./layout";
import { useNewChatRoute } from "./use-new-chat-route";

// The project sidebar beside the bar has its own Projects heading under this destination's usual
// id, so the bar's copy takes its own.
const BAR_TEST_IDS: Partial<Record<SidebarNavAction["id"], string>> = {
  library: "quick-access-library",
};

function DestinationButton({
  action,
  badge,
  trailingCount,
  onBeforeNavigate,
}: {
  action: SidebarNavAction;
  badge?: number;
  trailingCount?: number;
  onBeforeNavigate: () => void;
}) {
  const { t } = useTranslation();
  const handlePress = useCallback(() => {
    onBeforeNavigate();
    action.onPress();
  }, [action, onBeforeNavigate]);
  return (
    <SidebarHeaderRow
      icon={action.icon}
      label={action.label}
      tooltip={t(`sidebar.tooltips.${action.id}`)}
      onPress={handlePress}
      isActive={action.isActive}
      badge={badge}
      trailingCount={trailingCount}
      testID={BAR_TEST_IDS[action.id] ?? action.testID}
      variant="compact"
    />
  );
}

function UsageButton() {
  const { t } = useTranslation();
  const openUsage = useOpenSidebarUsage();
  const isOpen = useSidebarUsageOpen();
  return (
    <SidebarHeaderRow
      icon={CircleGauge}
      label={t(builtinSidebarNavLabelKey("usage"))}
      tooltip={t("sidebar.tooltips.usage")}
      onPress={openUsage}
      isActive={isOpen}
      testID="sidebar-usage-icon"
      variant="compact"
    />
  );
}

/**
 * The icon-only bar on the far left of wide layouts. It stays when the project sidebar is
 * collapsed. Design is always an icon here. Other plugin items have their own rows in the docked
 * sidebar, so the bar carries them only while the sidebar is not docked.
 */
export function QuickAccessBar({ sidebarDocked }: { sidebarDocked: boolean }) {
  const { t } = useTranslation();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const actions = useSidebarNavActions();
  const activity = useActivityCounts();
  const sharedApps = useSharedAppsNavState();
  const newChatRoute = useNewChatRoute();
  // The bar is the desktop sidebar's top row list, so Settings > Sidebar decides what it shows.
  const navItems = useVisibleSidebarNavItems();
  const destinations = useMemo(
    () =>
      navItems.filter(
        (item): item is BuiltinSidebarNavItem<"header"> =>
          item.kind === "builtin" &&
          // Home already opens New Chat.
          // Every other switched-on item gets an icon, including Shared Content before
          // anything has been shared: its page has its own empty state.
          item.id !== "new-workspace" &&
          Boolean(actions[item.id]),
      ),
    [actions, navItems],
  );
  // Plugin rows come from the same saved list, so the rail and the sidebar agree on what exists.
  const pluginItems = useMemo(
    () =>
      navItems.filter(
        (item): item is PluginSidebarNavItem<"header"> =>
          item.kind === "plugin" &&
          (!sidebarDocked || QUICK_ACCESS_PLUGIN_IDS.has(item.group.pluginId)),
      ),
    [navItems, sidebarDocked],
  );
  const upperGroupRef = useRef<View | null>(null);
  // An overlaid project sidebar closes when the bar takes the person elsewhere.
  const closeOverlay = usePanelStore((state) => state.showMobileAgent);
  const openHome = useCallback(() => {
    closeOverlay();
    // Already on a new chat: swap it in place, so a second press never stacks another copy.
    if (pathname === "/new") router.replace(newChatRoute);
    else router.push(newChatRoute);
  }, [closeOverlay, newChatRoute, pathname]);
  const barStyle = useMemo(
    () => [styles.bar, { paddingTop: insets.top, paddingBottom: insets.bottom }],
    [insets.bottom, insets.top],
  );

  return (
    <SidebarRailContext.Provider value>
      <View
        style={barStyle}
        testID="quick-access-bar"
        role="navigation"
        accessibilityLabel={t("quickAccess.bar")}
      >
        <View style={styles.dragArea}>
          <TitlebarDragRegion />
          <WindowChromeSafeArea placement="below" />
        </View>
        {/* The destinations get the whole column down to the computer button, and scroll past it. */}
        <ScrollView style={styles.upper}>
          <View
            ref={upperGroupRef}
            collapsable={false}
            style={styles.group}
            testID="quick-access-upper"
          >
            <SidebarHeaderRow
              icon={House}
              label={t("quickAccess.home")}
              onPress={openHome}
              isActive={pathname === "/new"}
              testID="quick-access-home"
              variant="compact"
            />
            {destinations.map((item) => (
              <DestinationButton
                key={item.key}
                action={actions[item.id]}
                badge={item.id === "activity" ? activity.total : undefined}
                trailingCount={item.id === "shared-apps" ? sharedApps.count : undefined}
                onBeforeNavigate={closeOverlay}
              />
            ))}
            {pluginItems.map((item) => (
              <PluginSidebarItem
                key={item.key}
                group={item.group}
                section="header"
                fallbackAnchorRef={upperGroupRef}
                onBeforeNavigate={closeOverlay}
              />
            ))}
          </View>
        </ScrollView>
        <View style={styles.group} testID="quick-access-lower">
          <QuickAccessComputers onBeforeNavigate={closeOverlay} />
          <UsageSidebarRoot>
            <UsageButton />
          </UsageSidebarRoot>
          <QuickAccessAccountMenu onBeforeNavigate={closeOverlay} />
        </View>
      </View>
    </SidebarRailContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: {
    width: QUICK_ACCESS_BAR_WIDTH,
    backgroundColor: theme.colors.surfaceSidebar,
    borderRightWidth: 1,
    borderRightColor: theme.colors.border,
    alignItems: "center",
    userSelect: "none",
  },
  dragArea: { position: "relative", alignSelf: "stretch", minHeight: theme.spacing[2] },
  upper: { alignSelf: "stretch", flex: 1, minHeight: 0, marginBottom: theme.spacing[2] },
  group: { alignItems: "center", gap: theme.spacing[1], paddingBottom: theme.spacing[2] },
}));
