/*
 * Adapted from plugins/host-monitor in a31521424/paseo-kit (Apache-2.0), Copyright (c) 2026-present
 * banbxio. Modified by Amble Contributors; see the server feature's THIRD_PARTY_NOTICES.md.
 */
import type { ComputerStats } from "@getpaseo/protocol/computer-stats";
import { useFetchQuery } from "@/data/query";
import { PressHighlight } from "@/components/ui/press-highlight";
import Cpu from "lucide-react-native/icons/cpu";
import HardDrive from "lucide-react-native/icons/hard-drive";
import MemoryStick from "lucide-react-native/icons/memory-stick";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useSidebarToolsHost } from "@/components/sidebar/sidebar-host";
import { useAppSettings } from "@/hooks/use-settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { diskPercent, sumDisks } from "./disks";
import { formatBytes, formatPercent } from "./format";

const REFRESH_MS = 2000;
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedCpu = withUnistyles(Cpu);
const ThemedMemory = withUnistyles(MemoryStick);
const ThemedDisk = withUnistyles(HardDrive);

function loadStyle(percent: number) {
  if (percent >= 90) return styles.danger;
  if (percent >= 70) return styles.warning;
  return styles.calm;
}

function valueStyle(percent: number) {
  if (percent >= 90) return [styles.value, styles.valueDanger];
  if (percent >= 70) return [styles.value, styles.valueWarning];
  return styles.value;
}

function Metric({ Icon, percent }: { Icon: typeof ThemedCpu; percent: number }) {
  return (
    <View style={styles.metric}>
      <Icon size={ICON_SIZE.sm} uniProps={mutedIcon} />
      <Text numberOfLines={1} style={valueStyle(percent)}>
        {formatPercent(percent)}
      </Text>
    </View>
  );
}

function Meter({ percent }: { percent: number }) {
  return (
    <View style={styles.track}>
      <View
        style={[
          styles.fill,
          loadStyle(percent),
          { width: `${Math.min(Math.max(percent, 0), 100)}%` },
        ]}
      />
    </View>
  );
}

function Detail({ label, value, percent }: { label: string; value: string; percent: number }) {
  return (
    <View style={styles.detail}>
      <View style={styles.detailHeader}>
        <Text numberOfLines={1} style={styles.detailLabel}>
          {label}
        </Text>
        <Text numberOfLines={1} style={styles.detailValue}>
          {value}
        </Text>
      </View>
      <Meter percent={percent} />
    </View>
  );
}

function Details({ stats, memoryPercent }: { stats: ComputerStats; memoryPercent: number }) {
  const { t } = useTranslation();
  return (
    <View style={styles.details} testID="sidebar-computer-stats-details">
      <Text numberOfLines={1} style={styles.detailLabel}>
        {stats.hostname}
      </Text>
      <Detail
        label={t("builtInTools.computer.cpu")}
        value={formatPercent(stats.current.cpuPercent)}
        percent={stats.current.cpuPercent}
      />
      <Detail
        label={t("builtInTools.computer.memory")}
        value={`${formatBytes(stats.memory.usedBytes)} / ${formatBytes(stats.memory.totalBytes)}`}
        percent={memoryPercent}
      />
      {stats.disks.map((disk) => (
        <Detail
          key={disk.mount}
          label={stats.disks.length > 1 ? disk.mount : t("builtInTools.computer.disk")}
          value={`${formatBytes(disk.usedBytes)} / ${formatBytes(disk.totalBytes)}`}
          percent={diskPercent(disk)}
        />
      ))}
    </View>
  );
}

function rowStyle({ hovered }: PressableStateCallbackType & { hovered?: boolean }) {
  return [styles.row, hovered && styles.rowHovered];
}

function Row({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const { data } = useFetchQuery({
    dataShape: "value",
    staleTimeMs: REFRESH_MS,
    queryKey: ["computer-stats", serverId],
    queryFn: () => client!.getComputerStats(),
    enabled: client !== null,
    refetchInterval: REFRESH_MS,
  });
  if (!data) return null;
  const memoryPercent =
    data.memory.totalBytes > 0 ? (data.memory.usedBytes / data.memory.totalBytes) * 100 : 0;
  return (
    <View>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t("builtInTools.computer.title")}
        aria-expanded={open}
        onPress={toggle}
        style={rowStyle}
        testID="sidebar-computer-stats"
      >
        <Metric Icon={ThemedCpu} percent={data.current.cpuPercent} />
        <Metric Icon={ThemedMemory} percent={memoryPercent} />
        {data.disks.length > 0 ? (
          <Metric Icon={ThemedDisk} percent={sumDisks(data.disks).percent} />
        ) : null}
      </PressHighlight>
      {open ? <Details stats={data} memoryPercent={memoryPercent} /> : null}
    </View>
  );
}

/** CPU, memory and disk use in their own sidebar row. Nothing while switched off. */
export function ComputerStatsSidebarRow() {
  const enabled = useAppSettings().settings.sidebarComputerStats;
  const { serverId, available } = useSidebarToolsHost();
  return enabled && available ? <Row serverId={serverId} /> : null;
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 32,
    marginHorizontal: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.lg,
  },
  rowHovered: { backgroundColor: theme.colors.surface2 },
  metric: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], minWidth: 0 },
  value: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  valueWarning: { color: theme.colors.statusWarning },
  valueDanger: { color: theme.colors.statusDanger },
  calm: { backgroundColor: theme.colors.foregroundMuted },
  warning: { backgroundColor: theme.colors.statusWarning },
  danger: { backgroundColor: theme.colors.statusDanger },
  details: {
    gap: theme.spacing[2],
    marginHorizontal: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingBottom: theme.spacing[2],
  },
  detail: { gap: theme.spacing[1] },
  detailHeader: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[2] },
  detailLabel: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  detailValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  track: {
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
    backgroundColor: theme.colors.surface2,
  },
  fill: { height: "100%" },
}));
