/*
 * Adapted from plugins/host-monitor in a31521424/paseo-kit (Apache-2.0), Copyright (c) 2026-present
 * banbxio. Modified by Amble Contributors; see THIRD_PARTY_NOTICES.md.
 */
import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import type { PluginPopoverProps, PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useCallback, useState } from "react";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
} from "react-native";
import type { hostStatsRpc } from "../shared/stats";
import { formatBytes, formatPercent, formatUptime } from "./format";
import { diskPercent, sumDisks } from "./disks";
import { Meter, Sparkline, loadColor, useHostStats } from "./stats";

// Geometry follows the built-in usage summary in the same footer.
const ICON_SIZE = 14;
const FONT_SIZE = 12;
const ICON_GAP = 6;
const METRIC_GAP = 10;
const MIN_METER_WIDTH = 16;
const METER_GAP = 4;
const METER_HEIGHT = 6;

type HostStats = RpcOutput<typeof hostStatsRpc>;

type MetricKey = "cpu" | "memory" | "disk";

/** Which metrics fit, and whether the percentages get meters. */
interface LineLayout {
  shown: readonly Metric[];
  meters: boolean;
}

interface Metric {
  key: MetricKey;
  icon: string;
  text: string;
  percent: number;
}

// On a narrow sidebar disk goes first; CPU and memory always stay.
const DROP_ORDER: readonly MetricKey[] = ["disk"];

function metricsOf(stats: HostStats): Metric[] {
  const { current, memory, disks } = stats;
  const memoryPercent = (memory.usedBytes / memory.totalBytes) * 100;
  const metrics: Metric[] = [
    {
      key: "cpu",
      icon: "Cpu",
      text: formatPercent(current.cpuPercent),
      percent: current.cpuPercent,
    },
    {
      key: "memory",
      icon: "MemoryStick",
      text: formatPercent(memoryPercent),
      percent: memoryPercent,
    },
  ];
  if (disks.length > 0) {
    const { percent } = sumDisks(disks);
    metrics.push({ key: "disk", icon: "HardDrive", text: formatPercent(percent), percent });
  }
  return metrics;
}

// The widest text a slot can hold.
const SLOT_TEMPLATES = ["100%", "8.8%"];
// Used until the templates are measured.
const ESTIMATED_SLOT_WIDTH = FONT_SIZE * 2.6;
const TEXT_GAP = 4;

function MetricLine({
  theme,
  layout,
  slotWidth,
}: {
  theme: PluginTheme;
  layout: LineLayout;
  slotWidth: number;
}) {
  return layout.shown.map((metric, index) => {
    const metered = layout.meters;
    const valueColor =
      metric.percent >= 70 ? loadColor(theme, metric.percent) : theme.colors.foreground;
    const textStyle = {
      color: valueColor,
      fontSize: FONT_SIZE,
      fontVariant: ["tabular-nums" as const],
    };
    return (
      <View
        key={metric.key}
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginLeft: index === 0 ? 0 : METRIC_GAP,
          // Meter slots share the leftover width, so the line fills the row.
          flexGrow: metered ? 1 : 0,
          flexShrink: metered ? 1 : 0,
        }}
      >
        <Icon name={metric.icon} size={ICON_SIZE} color={theme.colors.foregroundMuted} />
        {metered ? (
          <Meter
            theme={theme}
            percent={metric.percent}
            height={METER_HEIGHT}
            style={{
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: 0,
              minWidth: MIN_METER_WIDTH,
              marginLeft: ICON_GAP,
            }}
          />
        ) : null}
        {/* Fixed slot: changing digits never move anything around them. */}
        <Text
          numberOfLines={1}
          style={[
            textStyle,
            { width: slotWidth, marginLeft: metered ? METER_GAP : TEXT_GAP, textAlign: "right" },
          ]}
        >
          {metric.text}
        </Text>
      </View>
    );
  });
}

/** Width of a meterless line; depends only on fixed sizes, never on values. */
function lineWidth(metrics: readonly Metric[], slotWidth: number): number {
  let width = Math.max(metrics.length - 1, 0) * METRIC_GAP;
  width += metrics.length * (ICON_SIZE + TEXT_GAP + slotWidth);
  return width;
}

/** Meters when everything fits, else plain numbers; when neither fits, drop a metric and retry. */
function chooseLayout(
  available: number | null,
  metrics: readonly Metric[],
  slotWidth: number,
): LineLayout {
  let shown = metrics;
  if (available === null) return { shown, meters: false };
  for (const drop of [...DROP_ORDER, null]) {
    const plain = lineWidth(shown, slotWidth);
    const meterCount = shown.length;
    if (plain + meterCount * (ICON_GAP + MIN_METER_WIDTH + METER_GAP - TEXT_GAP) <= available) {
      return { shown, meters: true };
    }
    if (plain <= available || drop === null) return { shown, meters: false };
    shown = shown.filter((m) => m.key !== drop);
  }
  return { shown, meters: false };
}

function triggerStyle(theme: PluginTheme) {
  return ({ hovered }: PressableStateCallbackType & { hovered?: boolean }) => ({
    width: "100%" as const,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    overflow: "hidden" as const,
    minHeight: 28,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: hovered ? theme.colors.surface2 : undefined,
  });
}

function describe(stats: HostStats): string {
  const { current, memory, disks } = stats;
  const parts = [
    `CPU ${formatPercent(current.cpuPercent)}`,
    `memory ${formatPercent((memory.usedBytes / memory.totalBytes) * 100)}`,
  ];
  if (disks.length > 0) parts.push(`disk ${formatPercent(sumDisks(disks).percent)}`);
  return `Computer health: ${parts.join(", ")}`;
}

function layoutWidth(event: LayoutChangeEvent): number {
  return event.nativeEvent.layout.width;
}

export function HostStatusItem({ theme, openPopover }: PluginSidebarItemProps) {
  const { data } = useHostStats();
  const [available, setAvailable] = useState<number | null>(null);
  const [measuredSlot, setMeasuredSlot] = useState<number | null>(null);
  const onAvailable = useCallback((e: LayoutChangeEvent) => setAvailable(layoutWidth(e)), []);
  const onTemplate = useCallback((e: LayoutChangeEvent) => {
    const width = Math.ceil(layoutWidth(e));
    setMeasuredSlot((current) => Math.max(current ?? 0, width));
  }, []);

  // Like the built-in usage summary: nothing until there is something to show.
  if (!data) return null;
  const metrics = metricsOf(data);
  const slotWidth = measuredSlot ?? ESTIMATED_SLOT_WIDTH;
  const layout = chooseLayout(available, metrics, slotWidth);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={describe(data)}
      onPress={() => openPopover(HostPopover)}
      style={triggerStyle(theme)}
    >
      <View
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          overflow: "hidden",
        }}
        onLayout={onAvailable}
      >
        <MetricLine theme={theme} layout={layout} slotWidth={slotWidth} />
      </View>
      {/* Off-screen templates fix the slot width once, independent of live values. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: "absolute", top: 0, left: 0, width: 10_000, opacity: 0 }}
      >
        {SLOT_TEMPLATES.map((template) => (
          <Text
            key={template}
            onLayout={onTemplate}
            style={{ alignSelf: "flex-start", fontSize: FONT_SIZE, fontVariant: ["tabular-nums"] }}
          >
            {template}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

interface PreviewRowProps {
  theme: PluginTheme;
  icon: string;
  label: string;
  value: string;
  color: string;
  values: readonly number[];
}

function PreviewRow({ theme, icon, label, value, color, values }: PreviewRowProps) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: ICON_GAP }}>
        <Icon name={icon} size={ICON_SIZE} color={theme.colors.foregroundMuted} />
        <Text style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: FONT_SIZE }}>
          {label}
        </Text>
        <Text
          style={{
            color: theme.colors.foreground,
            fontSize: FONT_SIZE,
            fontVariant: ["tabular-nums"],
          }}
        >
          {value}
        </Text>
      </View>
      <Sparkline values={values} color={color} height={18} />
    </View>
  );
}

function DiskSection({ theme, disks }: { theme: PluginTheme; disks: HostStats["disks"] }) {
  const total = sumDisks(disks);
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: ICON_GAP }}>
        <Icon name="HardDrive" size={ICON_SIZE} color={theme.colors.foregroundMuted} />
        <Text style={{ flex: 1, color: theme.colors.foregroundMuted, fontSize: FONT_SIZE }}>
          Disk · {formatBytes(total.usedBytes)} / {formatBytes(total.totalBytes)}
        </Text>
        <Text
          style={{
            color: theme.colors.foreground,
            fontSize: FONT_SIZE,
            fontVariant: ["tabular-nums"],
          }}
        >
          {formatPercent(total.percent)}
        </Text>
      </View>
      {/* A single disk is the total itself: its meter, not a repeat of the same numbers. */}
      {disks.length === 1 ? (
        <Meter theme={theme} percent={total.percent} height={METER_HEIGHT - 2} />
      ) : null}
      {disks.length > 1
        ? disks.map((disk) => {
            const percent = diskPercent(disk);
            return (
              <View key={disk.mount} style={{ gap: 3, paddingLeft: ICON_SIZE + ICON_GAP }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: ICON_GAP }}>
                  <Text
                    numberOfLines={1}
                    ellipsizeMode="middle"
                    style={{ flex: 1, color: theme.colors.foreground, fontSize: FONT_SIZE - 1 }}
                  >
                    {disk.mount}
                  </Text>
                  <Text
                    style={{
                      color: theme.colors.foregroundMuted,
                      fontSize: FONT_SIZE - 1,
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatBytes(disk.usedBytes)} / {formatBytes(disk.totalBytes)} ·{" "}
                    <Text
                      style={{
                        color: percent >= 70 ? loadColor(theme, percent) : theme.colors.foreground,
                      }}
                    >
                      {formatPercent(percent)}
                    </Text>
                  </Text>
                </View>
                <Meter theme={theme} percent={percent} height={METER_HEIGHT - 2} />
              </View>
            );
          })
        : null}
    </View>
  );
}

function HostPopover({ theme, layout }: PluginPopoverProps) {
  const { data } = useHostStats();
  const rootStyle = {
    gap: 10,
    padding: layout.compact ? 16 : 12,
    minWidth: 240,
    backgroundColor: theme.colors.surface1,
  };
  if (!data) {
    return (
      <View style={rootStyle}>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: FONT_SIZE }}>Loading...</Text>
      </View>
    );
  }

  const { current, history, memory, disks } = data;
  const memoryPercent = (memory.usedBytes / memory.totalBytes) * 100;

  return (
    <View style={rootStyle}>
      <View style={{ gap: 2 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: FONT_SIZE + 1 }}>
          {data.hostname}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: FONT_SIZE - 1 }}>
          On for {formatUptime(data.uptimeSeconds)}
        </Text>
      </View>
      <PreviewRow
        theme={theme}
        icon="Cpu"
        label={`CPU · ${data.cpuCount} cores`}
        value={formatPercent(current.cpuPercent)}
        color={loadColor(theme, current.cpuPercent)}
        values={history.map((s) => s.cpuPercent)}
      />
      <PreviewRow
        theme={theme}
        icon="MemoryStick"
        label={`Memory · ${formatBytes(memory.usedBytes)} / ${formatBytes(memory.totalBytes)}`}
        value={formatPercent(memoryPercent)}
        color={loadColor(theme, memoryPercent)}
        values={history.map((s) => s.memoryPercent)}
      />
      {disks.length > 0 ? <DiskSection theme={theme} disks={disks} /> : null}
    </View>
  );
}
