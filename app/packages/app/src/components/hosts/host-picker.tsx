// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import Check from "lucide-react-native/icons/check";
import Plus from "lucide-react-native/icons/plus";
import Server from "lucide-react-native/icons/server";
import Settings from "lucide-react-native/icons/settings";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { HostStatusDot } from "@/components/host-status-dot";
import {
  Combobox,
  useComboboxOptionRowAccessibilityProps,
  type ComboboxProps,
} from "@/components/ui/combobox";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { defaultHostAppearance, resolveHostIcon, type HostAppearance } from "@/hosts/appearance";
import { HostIconGlyph, HostLatencyLabel } from "@/hosts/host-icon";
import {
  HostPickerConnectionLine,
  useHostPickerProfile,
} from "@/features/host-presence/hosts/picker/index";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { orderHostsLocalFirst } from "@/types/host-connection";
import {
  ADD_HOST_OPTION_ID,
  ALL_HOSTS_OPTION_ID,
  ENABLE_BUILT_IN_DAEMON_OPTION_ID,
  getHostPickerLabel,
  MANAGE_HOSTS_OPTION_ID,
} from "./host-picker-constants";

export {
  ADD_HOST_OPTION_ID,
  ALL_HOSTS_OPTION_ID,
  ENABLE_BUILT_IN_DAEMON_OPTION_ID,
  getHostPickerLabel,
};

const SEARCHABLE_THRESHOLD = 10;
const DEFAULT_DESKTOP_MIN_WIDTH = 328;
const LEADING_RAIL_SIZE = 16;
const HOST_ROW_ICON_SIZE = 14;
type RenderHostOption = NonNullable<ComboboxProps["renderOption"]>;

const ThemedCheck = withUnistyles(Check);
const ThemedPlus = withUnistyles(Plus);
const ThemedServer = withUnistyles(Server);
const ThemedSettings = withUnistyles(Settings);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

export interface HostPickerHost {
  serverId: string;
  label: string;
  /** Amble: why this computer cannot be picked here; its row says so and takes no press. */
  unavailableReason?: string;
}

export interface HostPickerOptionProps {
  serverId: string;
  label: string;
  appearance: HostAppearance;
  /** Amble: "Connected · endpoint" in place of the connection line. */
  showActiveConnection?: boolean;
  selected?: boolean;
  active: boolean;
  onPress: () => void;
  testID?: string;
  unavailableReason?: string;
}

export function HostPickerOption({
  serverId,
  label,
  appearance: appearanceProp,
  showActiveConnection,
  selected,
  active,
  onPress,
  testID,
  unavailableReason,
}: HostPickerOptionProps): ReactElement {
  const status = useHostRuntimeConnectionStatus(serverId);
  const detectedMachineKind = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.machineKind ?? null,
  );
  const { appearance, platform } = useHostPickerProfile(serverId, appearanceProp);
  const resolvedIcon = resolveHostIcon({ appearance, detectedMachineKind, platform });
  const [hovered, setHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const isOffline = status === "offline" || status === "error";
  const unavailable = Boolean(unavailableReason);
  const accessibilityState = useMemo(() => ({ disabled: unavailable }), [unavailable]);
  const rowAccessibility = useComboboxOptionRowAccessibilityProps(selected);

  return (
    <View
      style={styles.rowEnvelope}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <PressHighlight
        {...rowAccessibility}
        testID={testID}
        onPress={onPress}
        disabled={unavailable}
        highlightStyle={styles.rowHighlighted}
        style={[styles.hostRow, !unavailable && (hovered || active) && styles.rowHighlighted]}
        accessibilityRole={rowAccessibility ? undefined : "button"}
        accessibilityLabel={unavailableReason ? `${label}. ${unavailableReason}` : label}
        accessibilityState={accessibilityState}
      >
        <View style={styles.leadingRailSlot}>
          <HostStatusDot serverId={serverId} />
        </View>
        <View style={styles.hostBody}>
          <View style={styles.hostHeaderRow}>
            <HostIconGlyph
              icon={resolvedIcon}
              color={appearance.color}
              size={HOST_ROW_ICON_SIZE}
              style={styles.hostGlyph}
            />
            <Text
              style={[styles.hostName, (isOffline || unavailable) && styles.hostNameMuted]}
              numberOfLines={1}
            >
              {label}
            </Text>
          </View>
          {unavailableReason ? (
            <Text style={styles.hostReason}>{unavailableReason}</Text>
          ) : (
            <HostPickerConnectionLine
              serverId={serverId}
              showActiveConnection={showActiveConnection}
            />
          )}
        </View>
        <View style={styles.hostTrailing}>
          <HostLatencyLabel serverId={serverId} />
          {selected ? <ThemedCheck size={ICON_SIZE.sm} uniProps={mutedIconMapping} /> : null}
        </View>
      </PressHighlight>
    </View>
  );
}

function AllHostsOption({
  label: labelOverride,
  active,
  selected,
  onPress,
  testID,
}: {
  label?: string;
  active: boolean;
  selected?: boolean;
  onPress: () => void;
  testID?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const label = labelOverride ?? t("sidebar.display.hostFilter.all");
  const rowAccessibility = useComboboxOptionRowAccessibilityProps(selected);

  return (
    <View
      style={styles.rowEnvelope}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <PressHighlight
        {...rowAccessibility}
        testID={testID}
        onPress={onPress}
        highlightStyle={styles.rowHighlighted}
        style={[styles.actionRow, (hovered || active) && styles.rowHighlighted]}
        accessibilityRole={rowAccessibility ? undefined : "button"}
        accessibilityLabel={label}
      >
        <View style={styles.leadingRailSlot}>
          <ThemedServer size={LEADING_RAIL_SIZE} uniProps={mutedIconMapping} />
        </View>
        <Text style={styles.actionLabel} numberOfLines={1}>
          {label}
        </Text>
        {selected ? <ThemedCheck size={ICON_SIZE.sm} uniProps={mutedIconMapping} /> : null}
      </PressHighlight>
    </View>
  );
}

function ActionOptionRow({
  kind,
  active,
  showDivider,
  onPress,
  testID,
}: {
  kind: "add" | "enableBuiltInDaemon" | "manage";
  active: boolean;
  showDivider: boolean;
  onPress: () => void;
  testID?: string;
}): ReactElement {
  const { t } = useTranslation();
  const [hovered, setHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const label = {
    add: t("settings.addHost"),
    enableBuiltInDaemon: t("settings.enableBuiltInDaemon"),
    manage: t("quickAccess.manageComputers"),
  }[kind];
  const ActionIcon = { add: ThemedPlus, enableBuiltInDaemon: ThemedServer, manage: ThemedSettings }[
    kind
  ];
  const rowAccessibility = useComboboxOptionRowAccessibilityProps(false);

  return (
    <View>
      {showDivider ? <View style={styles.actionSectionDivider} /> : null}
      <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
        <PressHighlight
          {...rowAccessibility}
          testID={testID}
          onPress={onPress}
          highlightStyle={styles.rowHighlighted}
          style={[styles.actionRow, (hovered || active) && styles.rowHighlighted]}
          accessibilityRole={rowAccessibility ? undefined : "button"}
          accessibilityLabel={label}
        >
          <View style={styles.leadingRailSlot}>
            <ActionIcon size={LEADING_RAIL_SIZE} uniProps={mutedIconMapping} />
          </View>
          <Text style={styles.actionLabel} numberOfLines={1}>
            {label}
          </Text>
        </PressHighlight>
      </View>
    </View>
  );
}

export interface HostPickerProps {
  hosts: HostPickerHost[];
  value: string;
  onSelect: (id: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: React.RefObject<View | null>;
  restoreFocusRef?: ComboboxProps["restoreFocusRef"];
  includeAllHost?: boolean;
  /** Amble: label for the all-computers option. */
  allHostLabel?: string;
  includeAddHost?: boolean;
  onAddHost?: () => void;
  includeEnableBuiltInDaemon?: boolean;
  onEnableBuiltInDaemon?: () => void;
  /** Adds a last "Manage computers" row. */
  onManageHosts?: () => void;
  showActiveConnection?: boolean;
  searchable?: boolean;
  title?: string;
  desktopPlacement?: ComboboxProps["desktopPlacement"];
  desktopMinWidth?: number;
  addHostTestID?: string;
  hostOptionTestID?: (serverId: string) => string;
  children: ReactNode;
}

export function HostPicker({
  hosts,
  value,
  onSelect,
  open,
  onOpenChange,
  anchorRef,
  restoreFocusRef,
  includeAllHost,
  allHostLabel,
  includeAddHost,
  onAddHost,
  includeEnableBuiltInDaemon,
  onEnableBuiltInDaemon,
  onManageHosts,
  showActiveConnection,
  searchable,
  title,
  desktopPlacement = "bottom-start",
  desktopMinWidth = DEFAULT_DESKTOP_MIN_WIDTH,
  addHostTestID,
  hostOptionTestID,
  children,
}: HostPickerProps): ReactElement {
  const { t } = useTranslation();
  const localServerId = useLocalDaemonServerId();
  const allHostProfiles = useHosts();
  const orderedHosts = useMemo(
    () => orderHostsLocalFirst(hosts, localServerId),
    [hosts, localServerId],
  );

  const appearanceByServerId = useMemo(() => {
    const map = new Map<string, HostAppearance>();
    for (const profile of allHostProfiles) {
      map.set(profile.serverId, profile.appearance);
    }
    return map;
  }, [allHostProfiles]);

  useEffect(() => {
    if (!open) return;
    getHostRuntimeStore().refreshActiveLatencies(orderedHosts.map((host) => host.serverId));
  }, [open, orderedHosts]);

  const options = useMemo(() => {
    const hostOptions = orderedHosts.map((host) => ({ id: host.serverId, label: host.label }));
    if (includeAllHost) {
      hostOptions.unshift({
        id: ALL_HOSTS_OPTION_ID,
        label: allHostLabel ?? t("sidebar.display.hostFilter.all"),
      });
    }
    if (includeAddHost) {
      hostOptions.push({ id: ADD_HOST_OPTION_ID, label: t("settings.addHost") });
    }
    if (includeEnableBuiltInDaemon) {
      hostOptions.push({
        id: ENABLE_BUILT_IN_DAEMON_OPTION_ID,
        label: t("settings.enableBuiltInDaemon"),
      });
    }
    if (onManageHosts) {
      hostOptions.push({ id: MANAGE_HOSTS_OPTION_ID, label: t("quickAccess.manageComputers") });
    }
    return hostOptions;
  }, [
    orderedHosts,
    includeAllHost,
    allHostLabel,
    includeAddHost,
    includeEnableBuiltInDaemon,
    onManageHosts,
    t,
  ]);

  let firstActionOptionId: string | null = null;
  if (includeAddHost) {
    firstActionOptionId = ADD_HOST_OPTION_ID;
  } else if (includeEnableBuiltInDaemon) {
    firstActionOptionId = ENABLE_BUILT_IN_DAEMON_OPTION_ID;
  }

  const isSearchable = searchable === true && orderedHosts.length > SEARCHABLE_THRESHOLD;
  const resolvedTitle = title ?? t("sidebar.actions.hosts");

  const unavailableReasons = useMemo(
    () => new Map(hosts.map((host) => [host.serverId, host.unavailableReason])),
    [hosts],
  );

  const handleSelect = useCallback(
    (id: string) => {
      // Amble: the keyboard reaches rows that take no press.
      if (unavailableReasons.get(id)) return;
      if (id === ADD_HOST_OPTION_ID) {
        onOpenChange(false);
        onAddHost?.();
        return;
      }
      if (id === ENABLE_BUILT_IN_DAEMON_OPTION_ID) {
        onOpenChange(false);
        onEnableBuiltInDaemon?.();
        return;
      }
      if (id === MANAGE_HOSTS_OPTION_ID) {
        onOpenChange(false);
        onManageHosts?.();
        return;
      }
      onSelect(id);
      onOpenChange(false);
    },
    [onAddHost, onEnableBuiltInDaemon, onManageHosts, onOpenChange, onSelect, unavailableReasons],
  );

  const renderOption = useCallback<RenderHostOption>(
    ({ option, selected, active, onPress }) => {
      if (option.id === ALL_HOSTS_OPTION_ID) {
        return (
          <AllHostsOption
            label={option.label}
            active={active}
            selected={selected}
            onPress={onPress}
            testID={hostOptionTestID?.(option.id)}
          />
        );
      }
      if (option.id === ADD_HOST_OPTION_ID) {
        return (
          <ActionOptionRow
            kind="add"
            active={active}
            showDivider={firstActionOptionId === ADD_HOST_OPTION_ID && orderedHosts.length > 0}
            onPress={onPress}
            testID={addHostTestID}
          />
        );
      }
      if (option.id === ENABLE_BUILT_IN_DAEMON_OPTION_ID) {
        return (
          <ActionOptionRow
            kind="enableBuiltInDaemon"
            active={active}
            showDivider={
              firstActionOptionId === ENABLE_BUILT_IN_DAEMON_OPTION_ID && orderedHosts.length > 0
            }
            onPress={onPress}
          />
        );
      }
      if (option.id === MANAGE_HOSTS_OPTION_ID) {
        return (
          <ActionOptionRow
            kind="manage"
            active={active}
            showDivider={firstActionOptionId === null}
            onPress={onPress}
            testID="host-picker-manage"
          />
        );
      }
      const appearance = appearanceByServerId.get(option.id) ?? defaultHostAppearance();
      return (
        <HostPickerOption
          serverId={option.id}
          label={option.label}
          appearance={appearance}
          showActiveConnection={showActiveConnection}
          selected={selected}
          active={active}
          onPress={onPress}
          testID={hostOptionTestID?.(option.id)}
          unavailableReason={unavailableReasons.get(option.id)}
        />
      );
    },
    [
      addHostTestID,
      appearanceByServerId,
      firstActionOptionId,
      hostOptionTestID,
      orderedHosts.length,
      showActiveConnection,
      unavailableReasons,
    ],
  );

  return (
    <>
      {children}
      <Combobox
        options={options}
        value={value}
        onSelect={handleSelect}
        renderOption={renderOption}
        searchable={isSearchable}
        searchPlaceholder={t("sidebar.host.searchPlaceholder")}
        title={resolvedTitle}
        open={open}
        onOpenChange={onOpenChange}
        anchorRef={anchorRef}
        restoreFocusRef={restoreFocusRef}
        desktopPlacement={desktopPlacement}
        desktopMinWidth={desktopMinWidth}
      />
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  rowEnvelope: {
    position: "relative",
  },
  // Shared leading rail: the status dot on host rows and the '+' / All hosts glyph share one
  // centered 16px column aligned to the first line's 18px line-height.
  leadingRailSlot: {
    width: LEADING_RAIL_SIZE,
    height: 18,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  hostRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
    marginHorizontal: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  rowHighlighted: {
    backgroundColor: theme.colors.surfaceSelected,
  },
  hostBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  hostHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
  },
  hostGlyph: {
    flexShrink: 0,
  },
  hostName: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    lineHeight: 18,
    color: theme.colors.foreground,
  },
  hostNameMuted: {
    color: theme.colors.foregroundMuted,
  },
  hostReason: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  hostTrailing: {
    flexDirection: "row",
    alignItems: "center",
    height: 18,
    gap: theme.spacing[2],
    flexShrink: 0,
  },
  actionSectionDivider: {
    height: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
    marginVertical: theme.spacing[1],
  },
  // The row margin plus the row padding: where the latency labels above end.
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    marginHorizontal: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  actionLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: theme.fontSize.base,
    lineHeight: 18,
    color: theme.colors.foreground,
  },
}));
