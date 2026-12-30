import { useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { HostStatusDot } from "@/components/host-status-dot";
import { ComboboxItem } from "@/components/ui/combobox";
import type { SelectFieldRenderOptionInput } from "@/components/ui/select-field";
import { formatConnectionStatus } from "@/utils/daemons";
import type { HostRuntimeConnectionStatus } from "@/runtime/host-runtime";

interface HostSnapshotReader {
  getSnapshot?(serverId: string): { connectionStatus?: HostRuntimeConnectionStatus } | null;
}

/** The computer's status when the runtime knows it; unknown counts as usable. */
export function nativeHostStatus(
  runtime: unknown,
  serverId: string,
): HostRuntimeConnectionStatus | undefined {
  return (runtime as HostSnapshotReader | undefined)?.getSnapshot?.(serverId)?.connectionStatus;
}

export function isNativeHostOffline(runtime: unknown, serverId: string): boolean {
  const status = nativeHostStatus(runtime, serverId);
  return status !== undefined && status !== "online";
}

export interface NativeTargetOption {
  id: string;
  value: string;
  label: string;
  description: string;
  disabled: boolean;
  serverId: string;
}

export function nativeTargetOption(input: {
  runtime: unknown;
  id: string;
  label: string;
  serverId: string;
  hostLabel: string;
}): NativeTargetOption {
  const status = nativeHostStatus(input.runtime, input.serverId);
  return {
    id: input.id,
    value: input.id,
    label: input.label,
    description: status
      ? `${input.hostLabel} · ${formatConnectionStatus(status)}`
      : input.hostLabel,
    disabled: status !== undefined && status !== "online",
    serverId: input.serverId,
  };
}

export function nativeTargetOptions(
  runtime: unknown,
  entries: readonly {
    key: string;
    hostServerId: string;
    hostLabel: string;
    target: { label: string };
  }[],
  offlineHosts: readonly { serverId: string; label: string }[],
  /** Unused here; a caller memoizing the result passes the statuses it depends on. */
  _statuses?: string,
): NativeTargetOption[] {
  return [
    ...entries.map((entry) =>
      nativeTargetOption({
        runtime,
        id: entry.key,
        label: entry.target.label,
        serverId: entry.hostServerId,
        hostLabel: entry.hostLabel,
      }),
    ),
    // Only beside real devices: alone they would hide the "nothing found" screen.
    ...(entries.length ? offlineHosts : []).map((host) =>
      nativeTargetOption({
        runtime,
        id: `offline:${host.serverId}`,
        label: host.label,
        serverId: host.serverId,
        hostLabel: host.label,
      }),
    ),
  ];
}

/** The chosen device, unless its computer is offline. */
export function startableNativeEntry<Entry extends { key: string; hostServerId: string }>(
  runtime: unknown,
  entries: readonly Entry[],
  selected: string,
): Entry | undefined {
  const entry = entries.find((item) => item.key === selected);
  return entry && !isNativeHostOffline(runtime, entry.hostServerId) ? entry : undefined;
}

/** One row of the simulator picker: the device, its computer and whether that is online. */
export function renderNativeTargetOption(input: SelectFieldRenderOptionInput<string>) {
  return <NativeTargetRow {...input} />;
}

function NativeTargetRow({
  option,
  selected,
  active,
  onPress,
}: SelectFieldRenderOptionInput<string>) {
  const { serverId } = option as NativeTargetOption;
  const dot = useMemo(() => <HostStatusDot serverId={serverId} />, [serverId]);
  return (
    <ComboboxItem
      label={option.label}
      description={option.description}
      leadingSlot={dot}
      selected={selected}
      active={active}
      disabled={option.disabled}
      onPress={onPress}
    />
  );
}

/** The status dot beside the chosen device's icon. */
export function NativeTargetLeading({
  serverId,
  children,
}: {
  serverId: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.leading}>
      <HostStatusDot serverId={serverId} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  leading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
}));
