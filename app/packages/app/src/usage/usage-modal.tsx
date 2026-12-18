// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, SheetHeaderSubtitle } from "@/components/adaptive-modal-sheet";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { builtinSidebarNavLabelKey } from "@/sidebar-nav/model";
import { useHostUsageWithControls } from "./controls";
import { getHostPickerLabel } from "@/components/hosts/host-picker";
import { hasHostChoice, useUsageHostSelection } from "./hosts";
import { UsageBody, UsageMessage } from "./usage-section";
import { UsageHistoryPanel } from "./usage-history-panel";

type UsageTab = "limits" | "history";

interface UsageModalProps {
  visible: boolean;
  onClose: () => void;
  onDismiss: () => void;
}

/**
 * Usage over the current screen: a dialog on wide layouts, a bottom sheet on compact ones. It
 * shows the usage host's reports with pins, and Refresh all and Settings in its title row. With more
 * than one host, the host shown is the title's subtitle, and Settings is where it is picked.
 */
export function UsageModal(props: UsageModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<UsageTab>("limits");
  const { serverId, connectedHosts, select } = useUsageHostSelection();
  const hostSelection = useMemo(
    () => ({ hosts: connectedHosts, serverId: serverId ?? "", onSelect: select }),
    [connectedHosts, select, serverId],
  );
  const { view, display, refresh, controls, openOptions } = useHostUsageWithControls(hostSelection);
  const hostLabel =
    serverId && hasHostChoice(hostSelection)
      ? getHostPickerLabel(hostSelection.hosts, serverId)
      : undefined;
  // One frame whether or not a host has connected yet, and it is not keyed by host: replacing it
  // would dismiss a compact sheet, and Usage with it.
  return (
    <UsageModalFrame
      {...props}
      actions={serverId && tab === "limits" ? controls : undefined}
      subtitle={hostLabel}
    >
      {serverId ? (
        // Keyed by host so state the cards hold, such as a refresh in flight, never shows on
        // another host's cards.
        <View key={serverId} testID={`usage-host-${serverId}`}>
          <View style={styles.tabRow}>
            <SegmentedControl
              options={[
                {
                  value: "limits",
                  label: t("providerUsage.tabs.limits", { defaultValue: "Limits" }),
                  testID: "usage-tab-limits",
                },
                {
                  value: "history",
                  label: t("providerUsage.tabs.history", { defaultValue: "History" }),
                  testID: "usage-tab-history",
                },
              ]}
              value={tab}
              onValueChange={setTab}
              size="sm"
              variant="grouped"
              fill
              testID="usage-tabs"
            />
          </View>
          {tab === "limits" ? (
            <UsageBody
              serverId={serverId}
              view={view}
              display={display}
              onRefresh={refresh}
              onOpenSources={openOptions}
            />
          ) : (
            <UsageHistoryPanel serverId={serverId} />
          )}
        </View>
      ) : (
        <UsageMessage text={t("providerUsage.noHosts")} />
      )}
    </UsageModalFrame>
  );
}

function UsageModalFrame({
  visible,
  onClose,
  onDismiss,
  actions,
  subtitle,
  children,
}: UsageModalProps & { actions?: ReactNode; subtitle?: string; children: ReactNode }) {
  const { t } = useTranslation();
  const title = t(builtinSidebarNavLabelKey("usage"));
  const header = useMemo(
    () => ({
      title,
      titleTestID: "usage-modal-title",
      subtitle: subtitle ? (
        <SheetHeaderSubtitle text={subtitle} testID="usage-modal-host" />
      ) : undefined,
      actions,
    }),
    [actions, subtitle, title],
  );
  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={onClose}
      onDismiss={onDismiss}
      desktopMaxWidth={640}
      contextBridge={null}
      testID="usage-modal"
    >
      <View testID="usage-modal-body">{children}</View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  tabRow: {
    marginBottom: theme.spacing[3],
  },
}));
