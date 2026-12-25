import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DraggableList } from "@/components/draggable-list";
import type { DraggableRenderItemInfo } from "@/components/draggable-list.types";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PanelVisibilityProvider, usePanelVisible } from "@/components/settings/panel-visibility";
import { useProviderIcons, type ProviderIconComponent } from "@/components/provider-icons";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { UsageCard } from "./card";
import type { UsageDisplay } from "./display";
import { UsageDragHandle, useDragHandleReveal } from "./drag-handle";
import {
  EMPTY_DRAWER_STATE,
  groupUsageReports,
  summarizeAccount,
  toggleDrawer,
  type AccountSummary,
  type DrawerState,
  type UsageReportGroup,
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
  dragging,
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
  dragging: boolean;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  const { arrangement, ...revealTarget } = useDragHandleReveal(dragging);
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
          <View style={open ? undefined : styles.hidden} {...revealTarget}>
            <UsageCard
              serverId={serverId}
              entry={entry}
              display={display}
              pinnable={pinnable}
              refreshable={refreshable}
              showProvider={false}
              // A closed card stays mounted, and must not claim the drag handle.
              arrangement={open ? arrangement : undefined}
            />
          </View>
        </PanelVisibilityProvider>
      ) : null}
    </View>
  );
}

interface ProviderGroupProps {
  serverId: string;
  group: UsageReportGroup;
  display: UsageDisplay;
  pinnable: boolean;
  refreshable: boolean;
  drawers: DrawerState;
  visible: boolean;
  dragging: boolean;
  onToggle: (id: string) => void;
  /** Saves the order after one of the group's accounts is dropped. */
  onArrangeAccount: (sourceId: string, next: UsageReportEntry[], moved: string) => void;
}

function reportKey(entry: UsageReportEntry): string {
  return entry.id;
}

function groupKey(group: UsageReportGroup): string {
  return group.sourceId;
}

function ProviderUsageGroup({
  serverId,
  group,
  display,
  pinnable,
  refreshable,
  drawers,
  visible,
  dragging,
  onToggle,
  onArrangeAccount,
}: ProviderGroupProps) {
  const providerIcon = useProviderIcons(serverId);
  const Icon = providerIcon(group.sourceId);
  const { arrangement, ...revealTarget } = useDragHandleReveal(dragging);
  const hasSeveralAccounts = group.reports.length > 1;
  // A lone open card carries the provider's handle. Otherwise the header does.
  const headerDrags = hasSeveralAccounts || !drawers.expanded.has(group.reports[0]?.id ?? "");
  const renderDrawer = useCallback(
    (entry: UsageReportEntry, isDragging: boolean) => (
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
        dragging={isDragging}
        onToggle={onToggle}
      />
    ),
    [display, drawers, onToggle, pinnable, refreshable, serverId, visible],
  );
  const renderAccount = useCallback(
    ({ item, isActive }: DraggableRenderItemInfo<UsageReportEntry>) => renderDrawer(item, isActive),
    [renderDrawer],
  );
  const handleAccountDragEnd = useCallback(
    (next: UsageReportEntry[], moved: string) => onArrangeAccount(group.sourceId, next, moved),
    [group.sourceId, onArrangeAccount],
  );
  return (
    <View style={styles.group}>
      <View style={settingsStyles.card} testID={`usage-provider-${group.sourceId}`}>
        <View style={styles.providerHeader} {...revealTarget}>
          {headerDrags ? (
            <UsageDragHandle
              name={group.label}
              visible={arrangement.handleVisible}
              testID="usage-provider-drag-handle"
            />
          ) : null}
          <ProviderGroupIcon icon={Icon} uniProps={mutedIconColor} />
          <Text style={styles.provider}>{group.label}</Text>
        </View>
        {hasSeveralAccounts ? (
          <DraggableList
            data={group.reports}
            keyExtractor={reportKey}
            renderItem={renderAccount}
            onDragEnd={handleAccountDragEnd}
            extraData={drawers}
            scrollEnabled={false}
            useDragHandle
          />
        ) : (
          group.reports.map((entry) => renderDrawer(entry, dragging))
        )}
      </View>
    </View>
  );
}

/**
 * Usage grouped by provider: one container per provider with one drawer per account (account
 * label and weekly remaining), the full card mounted on first expand. Drawer state is keyed by
 * report id, so refreshes keep it. Providers, and the accounts inside one, drag into the user's
 * order.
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
  const { arrangeCards } = display;
  const groups = useMemo(() => groupUsageReports(reports), [reports]);
  const handleToggle = useCallback(
    (id: string) => setDrawers((previous) => toggleDrawer(previous, id)),
    [],
  );
  const handleProviderDragEnd = useCallback(
    (next: UsageReportGroup[], moved: string) =>
      arrangeCards({
        moved: next.find((group) => group.sourceId === moved)?.reports.map(reportKey) ?? [],
        after: next.flatMap((group) => group.reports.map(reportKey)),
      }),
    [arrangeCards],
  );
  const handleAccountDragEnd = useCallback(
    (sourceId: string, next: UsageReportEntry[], moved: string) =>
      arrangeCards({
        moved: [moved],
        after: groups.flatMap((group) =>
          (group.sourceId === sourceId ? next : group.reports).map(reportKey),
        ),
      }),
    [arrangeCards, groups],
  );
  const renderGroup = useCallback(
    ({ item, isActive }: DraggableRenderItemInfo<UsageReportGroup>) => (
      <ProviderUsageGroup
        serverId={serverId}
        group={item}
        display={display}
        pinnable={pinnable}
        refreshable={refreshable}
        drawers={drawers}
        visible={visible}
        dragging={isActive}
        onToggle={handleToggle}
        onArrangeAccount={handleAccountDragEnd}
      />
    ),
    [
      display,
      drawers,
      handleAccountDragEnd,
      handleToggle,
      pinnable,
      refreshable,
      serverId,
      visible,
    ],
  );
  return (
    <DraggableList
      data={groups}
      keyExtractor={groupKey}
      renderItem={renderGroup}
      onDragEnd={handleProviderDragEnd}
      extraData={drawers}
      scrollEnabled={false}
      useDragHandle
      containerStyle={styles.groups}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  // Each provider carries the gap below it, so a drag moves it with its slot; the list takes the
  // last one back.
  groups: { marginBottom: -theme.spacing[3] },
  group: { paddingBottom: theme.spacing[3] },
  providerHeader: {
    position: "relative",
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
