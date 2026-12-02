import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ChevronDown, ChevronRight } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { useProviderIcons, type ProviderIconComponent } from "@/components/provider-icons";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { UsageCard } from "./card";
import type { UsageDisplay } from "./display";
import {
  EMPTY_DRAWER_STATE,
  groupUsageReports,
  summarizeAccount,
  toggleDrawer,
  type AccountSummary,
} from "./overview-model";
import type { UsageReportEntry } from "./types";

const Down = withUnistyles(ChevronDown);
const Right = withUnistyles(ChevronRight);
const mutedIconColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function ProviderGroupIconBase({
  icon: Icon,
  color = "",
}: {
  icon: ProviderIconComponent;
  color?: string;
}) {
  return <Icon size={18} color={color} />;
}
const ProviderGroupIcon = withUnistyles(ProviderGroupIconBase);

function useSummaryText(summary: AccountSummary): string {
  const { t } = useTranslation();
  switch (summary.kind) {
    case "weekly":
      return t("providerUsage.account.weeklyRemaining", { percent: summary.percent });
    case "monthly":
      return t("providerUsage.account.monthlyRemaining", { percent: summary.percent });
    case "failed":
      return t("providerUsage.account.usageFailed");
    case "unavailable":
      return t("providerUsage.account.weeklyUnavailable");
  }
}

function AccountUsageDrawer({
  serverId,
  entry,
  display,
  pinnable,
  refreshable,
  open,
  visited,
  visible,
  onToggle,
}: {
  serverId: string;
  entry: UsageReportEntry;
  display: UsageDisplay;
  pinnable: boolean;
  refreshable: boolean;
  open: boolean;
  visited: boolean;
  visible: boolean;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  const account = entry.account.label || entry.sourceLabel;
  const summaryText = useSummaryText(useMemo(() => summarizeAccount(entry), [entry]));
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const handlePress = useCallback(() => onToggle(entry.id), [onToggle, entry.id]);
  return (
    <View style={styles.account}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t("providerUsage.account.drawerLabel", {
          account,
          summary: summaryText,
        })}
        accessibilityState={accessibilityState}
        aria-expanded={open}
        testID={`usage-drawer-${entry.id}`}
        style={styles.trigger}
        highlightStyle={styles.highlight}
        onPress={handlePress}
      >
        {open ? (
          <Down size={16} uniProps={mutedIconColor} />
        ) : (
          <Right size={16} uniProps={mutedIconColor} />
        )}
        <View style={styles.summary}>
          <Text style={styles.name} numberOfLines={1}>
            {account}
          </Text>
          <Text style={styles.remaining}>{summaryText}</Text>
        </View>
      </PressHighlight>
      {visited ? (
        <PanelVisibilityProvider visible={visible && open}>
          <View style={open ? undefined : styles.hidden}>
            <UsageCard
              serverId={serverId}
              entry={entry}
              display={display}
              pinnable={pinnable}
              refreshable={refreshable}
              showProvider={false}
            />
          </View>
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}

/**
 * Usage grouped by provider: one container per provider with one drawer per account (account
 * label and weekly remaining), the full card mounted on first expand. Drawer state is keyed by report id, so refreshes keep it.
 */
export function GroupedUsageReports({
  serverId,
  reports,
  display,
  pinnable,
  refreshable,
}: {
  serverId: string;
  reports: UsageReportEntry[];
  display: UsageDisplay;
  pinnable: boolean;
  refreshable: boolean;
}) {
  const [drawers, setDrawers] = useState(EMPTY_DRAWER_STATE);
  const visible = usePanelVisible();
  const providerIcon = useProviderIcons(serverId);
  const handleToggle = useCallback(
    (id: string) => setDrawers((previous) => toggleDrawer(previous, id)),
    [],
  );
  return (
    <View style={styles.groups}>
      {groupUsageReports(reports).map((group) => {
        const Icon = providerIcon(group.sourceId);
        return (
          <View
            key={group.sourceId}
            style={settingsStyles.card}
            testID={`usage-provider-${group.sourceId}`}
          >
            <View style={styles.providerHeader}>
              <ProviderGroupIcon icon={Icon} uniProps={mutedIconColor} />
              <Text style={styles.provider}>{group.label}</Text>
            </View>
            {group.reports.map((entry) => (
              <AccountUsageDrawer
                key={entry.id}
                serverId={serverId}
                entry={entry}
                display={display}
                pinnable={pinnable}
                refreshable={refreshable}
                open={drawers.expanded.has(entry.id)}
                visited={drawers.visited.has(entry.id)}
                visible={visible}
                onToggle={handleToggle}
              />
            ))}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  groups: { gap: theme.spacing[3] },
  providerHeader: {
    padding: theme.spacing[4],
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  provider: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  account: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
    padding: theme.spacing[3],
  },
  highlight: { backgroundColor: theme.colors.interactionHighlight },
  summary: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    alignItems: "center",
  },
  name: {
    flexGrow: 1,
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  remaining: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
