import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SidebarHeaderRow, SidebarRailContext } from "@/components/sidebar/sidebar-header-row";
import type { SidebarNavAction } from "@/components/sidebar/use-sidebar-nav-actions";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { UsageSidebarRoot } from "@/usage/sidebar-item";
import { useUsageInSidebar } from "@/usage/in-sidebar";
import { QuickAccessAccountMenu } from "./account-menu";
import { QuickAccessComputers } from "./computers-button";
import { UsageButton } from "./usage-button";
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

/**
 * The account at the foot of the wide sidebar, with the computer switcher and Usage beside it as
 * the icons they are on the bar. Usage keeps one place: its footer row, when that is switched on.
 */
export function SidebarAccountFooter({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const { t } = useTranslation();
  const { inSidebar: usageHasRow } = useUsageInSidebar();
  return (
    <SidebarRailContext.Provider value>
      <View
        style={styles.account}
        testID="sidebar-account-footer"
        accessibilityLabel={t("quickAccess.account")}
      >
        <QuickAccessAccountMenu onBeforeNavigate={onBeforeNavigate} showName />
        <QuickAccessComputers onBeforeNavigate={onBeforeNavigate} />
        {usageHasRow ? null : (
          <UsageSidebarRoot>
            <UsageButton />
          </UsageSidebarRoot>
        )}
      </View>
    </SidebarRailContext.Provider>
  );
}

const styles = StyleSheet.create((theme) => ({
  rows: { gap: 2, paddingBottom: theme.spacing[1.5] },
  account: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
