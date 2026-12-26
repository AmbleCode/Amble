import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import Monitor from "lucide-react-native/icons/monitor";
import Plus from "lucide-react-native/icons/plus";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import Settings from "lucide-react-native/icons/settings";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import { useHosts, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import { hostDisplayName, type HostProfile } from "@/types/host-connection";
import { resolveHostConnectionPresentation } from "@/utils/host-connection-presentation";
import type { HostConnectionState } from "@/utils/host-connection-presentation";
import { HostConnectionStatusLine } from "./host-connection-status-line";
import { useMobileHostPickerStore } from "./mobile-host-picker-store";
import { useComputerRefresh } from "./use-computer-refresh";
import {
  resolveMobileHostSelectorLabel,
  resolveMobileHostSelectorPresentation,
  resolveMobileHostSelectorTarget,
} from "./mobile-host-selector";
import { closePreviewsForDeselectedHosts } from "./preview-teardown";
import type { Theme } from "@/styles/theme";

const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const cardIconMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
});

const ThemedCheck = withUnistyles(Check);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedMonitor = withUnistyles(Monitor);
const ThemedSettings = withUnistyles(Settings);

/** Dot colour for the trigger's status line. Green only when the host is actually online. */
function statusDotStyle(state: HostConnectionState) {
  if (state === "connected") return styles.cardStatusDotConnected;
  if (state === "connecting") return styles.cardStatusDotConnecting;
  return styles.cardStatusDotOffline;
}

function MobileHostOption({
  host,
  selected,
  onToggle,
  onOpenSettings,
}: {
  host: HostProfile;
  selected: boolean;
  onToggle(serverId: string): void;
  onOpenSettings(serverId: string): void;
}) {
  const { t } = useTranslation();
  const { serverId } = host;
  const label = hostDisplayName(host);
  const snapshot = useHostRuntimeSnapshot(serverId);
  const accessibilityState = useMemo(() => ({ checked: selected }), [selected]);
  const presentation = useMemo(
    () => resolveHostConnectionPresentation({ host, snapshot }),
    [host, snapshot],
  );
  const toggle = useCallback(() => onToggle(serverId), [onToggle, serverId]);
  const openSettings = useCallback(() => onOpenSettings(serverId), [onOpenSettings, serverId]);
  return (
    <View style={styles.hostRow}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={accessibilityState}
        accessibilityLabel={label}
        aria-checked={selected}
        onPress={toggle}
        style={[styles.hostOption, selected && styles.hostOptionSelected]}
        testID={`mobile-host-option-${serverId}`}
      >
        <View style={styles.hostOptionText}>
          <Text numberOfLines={1} style={styles.hostOptionLabel}>
            {label}
          </Text>
          <HostConnectionStatusLine
            presentation={presentation}
            numberOfLines={2}
            testID={`mobile-host-option-status-${serverId}`}
          />
        </View>
        <View style={styles.hostOptionCheckSlot} testID={`mobile-host-option-check-${serverId}`}>
          {selected ? <ThemedCheck size={16} uniProps={mutedIconMapping} /> : null}
        </View>
      </Pressable>
      <Pressable
        onPress={openSettings}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={t("productNavigation.hostCard.openSettingsLabel", { host: label })}
        testID={`mobile-host-settings-${serverId}`}
        style={styles.hostSettings}
      >
        <ThemedSettings size={16} uniProps={mutedIconMapping} />
      </Pressable>
    </View>
  );
}

/**
 * The mobile host selection card in the Projects footer. It is the phone's one
 * host selector: the checkbox sheet writes the shared mobile host selection,
 * which drives the Projects list, Studio and the app launcher. Desktop keeps the
 * combobox card, where a host row opens that host's settings.
 *
 * The card owns only the trigger. `MobileHostPickerSheet` is rendered beside the
 * compact sidebar panel, so the sheet presents from the app root on iOS rather
 * than from inside the animated panel.
 */
export function MobileHostCard({ onAddHost }: { onAddHost(): void }) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const selectedServerIds = useMobileHostSelection((state) => state.serverIds);
  const openPicker = useMobileHostPickerStore((state) => state.openPicker);
  const selectedHosts = useMemo(
    () => hosts.filter((host) => selectedServerIds.includes(host.serverId)),
    [hosts, selectedServerIds],
  );
  const label = resolveMobileHostSelectorLabel(selectedHosts, hosts);
  const target = resolveMobileHostSelectorTarget(selectedHosts, hosts);
  const snapshot = useHostRuntimeSnapshot(target?.serverId ?? "");
  const presentation = useMemo(
    () =>
      resolveMobileHostSelectorPresentation({
        selectedHosts,
        hosts,
        snapshots: target ? new Map([[target.serverId, snapshot]]) : new Map(),
      }),
    [selectedHosts, hosts, target, snapshot],
  );
  const emptyState = hosts.length === 0;
  // One selected computer shows its OS; an aggregate multi-select or a host that
  // never reported a platform keeps the generic desktop icon.
  const TriggerIcon = resolveHostPlatformIcon(target?.platform, ThemedMonitor);
  return (
    <Pressable
      onPress={emptyState ? onAddHost : openPicker}
      testID="sidebar-hosts-trigger"
      accessibilityRole="button"
      accessibilityLabel={
        emptyState
          ? t("productNavigation.hostCard.addDevice")
          : t("productNavigation.hostCard.chooseComputer")
      }
      style={styles.card}
    >
      <View
        style={styles.cardIcon}
        testID={`sidebar-host-platform-${target?.platform ?? "generic"}`}
      >
        <TriggerIcon uniProps={cardIconMapping} />
      </View>
      <View style={styles.cardText}>
        <Text numberOfLines={1} style={styles.cardName}>
          {emptyState ? "Add a device" : label}
        </Text>
        {emptyState ? (
          <Text style={styles.cardStatus}>Connect a computer to get started</Text>
        ) : null}
        {!emptyState && presentation ? (
          <View style={styles.cardStatusRow}>
            <View style={[styles.cardStatusDot, statusDotStyle(presentation.state)]} />
            <HostConnectionStatusLine
              presentation={presentation}
              testID="sidebar-host-connection-status"
            />
          </View>
        ) : null}
      </View>
      {emptyState ? null : <ThemedChevronDown size={16} uniProps={mutedIconMapping} />}
    </Pressable>
  );
}

/**
 * The compact host checkbox sheet. `MobileSidebar` renders it beside the panel,
 * outside `MobilePanelOverlay`, so it presents from the app root on iOS. The
 * caller passes `onOpenDeviceAccess` only when this install runs the host, so
 * client devices never see companion device management.
 */
export function MobileHostPickerSheet({
  onAddHost,
  onOpenHostSettings,
  onOpenDeviceAccess,
}: {
  onAddHost(): void;
  onOpenHostSettings(serverId: string): void;
  onOpenDeviceAccess?: (serverId: string) => void;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const selectedServerIds = useMobileHostSelection((state) => state.serverIds);
  const toggle = useMobileHostSelection((state) => state.toggle);
  const open = useMobileHostPickerStore((state) => state.open);
  const closePicker = useMobileHostPickerStore((state) => state.closePicker);
  const serverIds = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const { refreshing, error, refresh } = useComputerRefresh(open, serverIds);
  const header = useMemo<SheetHeader>(
    () => ({
      title: t("productNavigation.hostCard.chooseComputer"),
      titleNumberOfLines: 2,
      subtitle: (
        <Text style={styles.note}>Projects, apps and messages stay with the selected hosts.</Text>
      ),
      actions: (
        <Button
          variant="ghost"
          leftIcon={RefreshCw}
          loading={refreshing}
          onPress={refresh}
          accessibilityLabel={t("productNavigation.hostCard.refreshComputers")}
          testID="mobile-refresh-computers"
        />
      ),
    }),
    [t, refreshing, refresh],
  );
  const close = useCallback(() => closePicker(), [closePicker]);
  const add = useCallback(() => {
    close();
    onAddHost();
  }, [close, onAddHost]);
  const openDeviceAccess = useCallback(() => {
    const firstSelected = selectedServerIds[0];
    if (!firstSelected || !onOpenDeviceAccess) return;
    close();
    onOpenDeviceAccess(firstSelected);
  }, [selectedServerIds, onOpenDeviceAccess, close]);
  const openHostSettings = useCallback(
    (serverId: string) => {
      close();
      onOpenHostSettings(serverId);
    },
    [close, onOpenHostSettings],
  );
  const toggleHost = useCallback(
    (serverId: string) => {
      const current = useMobileHostSelection.getState().serverIds;
      // The store keeps at least one host; a no-op toggle must not close a preview.
      if (current.includes(serverId) && current.length > 1)
        closePreviewsForDeselectedHosts([serverId]);
      toggle(serverId);
    },
    [toggle],
  );
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={open}
      onClose={close}
      header={header}
      testID="mobile-host-picker"
    >
      <View style={styles.sheet}>
        {error ? (
          <Text
            style={styles.note}
            accessibilityRole="alert"
            testID="mobile-computer-refresh-error"
          >
            {t(`productNavigation.hostCard.refreshError.${error}`)}
          </Text>
        ) : null}
        {hosts.map((host) => (
          <MobileHostOption
            key={host.serverId}
            host={host}
            selected={selectedServerIds.includes(host.serverId)}
            onToggle={toggleHost}
            onOpenSettings={openHostSettings}
          />
        ))}
        <Button variant="ghost" leftIcon={Plus} onPress={add} testID="mobile-add-device">
          Add another computer
        </Button>
        {onOpenDeviceAccess ? (
          <Button
            variant="ghost"
            leftIcon={Settings}
            disabled={selectedServerIds.length === 0}
            onPress={openDeviceAccess}
            testID="mobile-device-access"
          >
            Devices &amp; Access
          </Button>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    minHeight: 52,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  cardIcon: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface3,
  },
  cardText: { flex: 1, minWidth: 0 },
  cardName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  cardStatus: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: 3,
  },
  cardStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    marginTop: 3,
  },
  cardStatusDot: { width: 8, height: 8, borderRadius: theme.borderRadius.full },
  cardStatusDotConnected: { backgroundColor: theme.colors.statusSuccess },
  cardStatusDotConnecting: { backgroundColor: theme.colors.statusWarning },
  cardStatusDotOffline: { backgroundColor: theme.colors.statusDanger },
  sheet: { gap: theme.spacing[3] },
  note: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted },
  hostRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  hostOption: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
    backgroundColor: "transparent",
  },
  hostOptionSelected: {
    backgroundColor: theme.colors.surfaceSidebarSelected,
  },
  hostOptionLabel: {
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  hostOptionText: {
    flex: 1,
    minWidth: 0,
  },
  hostOptionCheckSlot: {
    width: theme.iconSize.md,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  hostSettings: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
}));
