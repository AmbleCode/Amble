import { usePathname } from "expo-router";
import Settings from "lucide-react-native/icons/settings";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SidebarHeaderRow, SidebarRailContext } from "@/components/sidebar/sidebar-header-row";
import { SidebarHelpMenu } from "@/components/sidebar/sidebar-help-menu";
import type { SidebarNavAction } from "@/components/sidebar/use-sidebar-nav-actions";
import { useShortcutKeys } from "@/keyboard";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { useUsageInSidebar } from "@/usage/in-sidebar";
import { QuickAccessAccountMenu } from "./account-menu";
import { QuickAccessComputers } from "./computers-button";
import { UsageButton } from "./usage-button";
import { useAccountIdentity } from "./use-account-identity";
import { useQuickAccessDestinations } from "./use-quick-access-destinations";

const includeEveryPlugin = () => true;

function DestinationRow({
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
  const handlePress = useCallback(() => {
    onBeforeNavigate();
    action.onPress();
  }, [action, onBeforeNavigate]);
  return (
    <SidebarHeaderRow
      icon={action.icon}
      label={action.label}
      shortcutKeys={action.shortcutKeys}
      onPress={handlePress}
      isActive={action.isActive}
      badge={badge}
      trailingCount={trailingCount}
      testID={action.testID}
      variant="compact"
    />
  );
}

/** Whether the wide sidebar has destination rows to draw under New Chat. */
export function useHasSidebarDestinationRows(): boolean {
  const { destinations, pluginItems } = useQuickAccessDestinations(includeEveryPlugin);
  return destinations.some((item) => item.id !== "library") || pluginItems.length > 0;
}

/**
 * The icon bar's destinations as labelled rows at the top of the docked project sidebar, in the
 * saved Settings > Sidebar order. Projects is the heading of the list below, so it has no row here.
 */
export function SidebarDestinationRows({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const { actions, ordered, activity, sharedApps } = useQuickAccessDestinations(includeEveryPlugin);
  const rowsRef = useRef<View | null>(null);
  return (
    <View ref={rowsRef} collapsable={false} style={styles.rows} testID="sidebar-destination-rows">
      {ordered.map((item) => {
        if (item.kind === "plugin") {
          return (
            <PluginSidebarItem
              key={item.key}
              group={item.group}
              section="header"
              fallbackAnchorRef={rowsRef}
              onBeforeNavigate={onBeforeNavigate}
            />
          );
        }
        if (item.id === "library") return null;
        return (
          <DestinationRow
            key={item.key}
            action={actions[item.id]}
            badge={item.id === "activity" ? activity.total : undefined}
            trailingCount={item.id === "shared-apps" ? sharedApps.count : undefined}
            onBeforeNavigate={onBeforeNavigate}
          />
        );
      })}
    </View>
  );
}

/** The labelled Settings button, which takes the account's place while nobody is signed in. */
function SettingsRow() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const activeWorkspace = useActiveWorkspaceSelection();
  const shortcutKeys = useShortcutKeys("paseo/settings.toggle");
  const openSettings = useCallback(() => {
    openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: false });
  }, [activeWorkspace]);
  return (
    <SidebarRailContext.Provider value={false}>
      <View style={styles.settings}>
        <SidebarHeaderRow
          icon={Settings}
          label={t("sidebar.actions.settings")}
          shortcutKeys={shortcutKeys}
          onPress={openSettings}
          isActive={pathname.startsWith("/settings")}
          testID="sidebar-settings"
          variant="inline"
          touchTarget
        />
      </View>
    </SidebarRailContext.Provider>
  );
}

/**
 * The foot of the wide sidebar, with the computer switcher and Usage as the icons they are on the
 * bar. Signed in, the account and its menu lead the line. Signed out, Settings and Help do, and
 * sign-in is under Settings > Account. Usage keeps one place: its footer row, when that is on.
 */
export function SidebarAccountFooter({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const { t } = useTranslation();
  const { signedIn } = useAccountIdentity();
  const { inSidebar: usageHasRow } = useUsageInSidebar();
  return (
    <SidebarRailContext.Provider value>
      <View
        style={styles.account}
        testID="sidebar-account-footer"
        accessibilityLabel={signedIn ? t("quickAccess.account") : undefined}
      >
        {signedIn ? (
          <QuickAccessAccountMenu onBeforeNavigate={onBeforeNavigate} showName />
        ) : (
          <>
            <SettingsRow />
            <SidebarHelpMenu />
          </>
        )}
        <QuickAccessComputers onBeforeNavigate={onBeforeNavigate} />
        {/* Opens the footer's Usage modal, which stays open when its switch removes this icon. */}
        {usageHasRow ? null : <UsageButton />}
      </View>
    </SidebarRailContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  rows: { gap: 2, paddingBottom: theme.spacing[1.5] },
  account: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  settings: { flex: 1, minWidth: 0 },
}));
