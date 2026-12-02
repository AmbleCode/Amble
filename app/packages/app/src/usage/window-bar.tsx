// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { TFunction } from "i18next";
import { Check, Pin } from "lucide-react-native";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  formatDisplayPct,
  formatProviderUsageLabel,
  formatResetLabel,
  formatResetTime,
  formatRunsOutLabel,
} from "./format";
import { UsageMeter } from "./meter";
import { displayPercent, usageWindowRowLabel } from "./model";
import { usagePace } from "./pace";
import { UsageDatapointLine } from "./datapoint-line";
import type { UsageDisplayAs } from "./preferences";
import { windowTone } from "./tone";
import type { UsageTone, UsageWindow } from "./types";
import { useRelativeTimeTick } from "./use-relative-time-tick";

// Pinned rows carry the pinned surface; hovering an unpinned row previews it at half strength,
// so a hover never reads as the selection. Pinned rows do not react to hover.
function highlightStyle(pinned: boolean, hovered: boolean) {
  if (pinned) return styles.highlightPinned;
  return hovered ? styles.highlightHovered : styles.highlightNone;
}

export function UsageWindowBar({
  window,
  displayAs,
  pinnable,
  pinned,
  onTogglePin,
  pinLabel,
  pinTestID,
  selection,
  retained = false,
  forecastAt,
}: {
  retained?: boolean;
  forecastAt: string | null;
  window: UsageWindow;
  displayAs: UsageDisplayAs;
  /** Whether the row pins the window to the sidebar. When false the row is a plain bar. */
  pinnable: boolean;
  pinned: boolean;
  onTogglePin: () => void;
  /** What the row pins, naming the source and window: "Pin Claude Session". */
  pinLabel: string;
  pinTestID: string;
  /** Present where the row chooses which number the composer indicator tracks. */
  selection?: { selected: boolean; onSelect: () => void; label: string };
}) {
  const { t, i18n } = useTranslation();
  const shownPct = displayPercent(window, displayAs);
  const now = useRelativeTimeTick({ enabled: window.runsOutAt != null || window.resetsAt != null });
  const pace = usagePace(window, forecastAt, now);
  const forecast = formatPace(pace, now, t);
  const countdown = formatResetLabel(window.resetsAt, retained, now, t);
  const exactTime = formatResetTime(window.resetsAt, now, t);

  const value =
    shownPct != null ? formatDisplayPct(shownPct, displayAs, i18n.resolvedLanguage, t) : "—";
  const accessibilityState = useMemo(() => ({ checked: pinned }), [pinned]);
  const selectionState = useMemo(() => ({ selected: selection?.selected }), [selection?.selected]);
  const datapoints = [countdown, exactTime, forecast?.label ?? null];
  const content = {
    label: formatProviderUsageLabel(window.id, window.label, t),
    value,
    datapoints,
    percent: shownPct ?? 0,
    tone: forecast?.tone ?? windowTone(window),
    pinned,
  };

  if (selection) {
    return (
      <Pressable
        onPress={selection.onSelect}
        accessibilityRole="button"
        accessibilityState={selectionState}
        accessibilityLabel={usageWindowRowLabel({
          pinLabel: selection.label,
          value,
          trailing: [countdown, exactTime].filter(Boolean).join(" · "),
        })}
        aria-pressed={selection.selected}
        style={styles.row}
        testID={pinTestID}
      >
        {({ hovered }: { hovered?: boolean }) => (
          <WindowRowContent
            {...content}
            highlight={highlightStyle(selection.selected, Boolean(hovered))}
            pinnable={false}
            selected={selection.selected}
          />
        )}
      </Pressable>
    );
  }

  if (!pinnable) {
    return (
      <View style={styles.row}>
        <WindowRowContent {...content} highlight={styles.highlightNone} pinnable={false} />
      </View>
    );
  }

  // The whole row pins the window to the sidebar Usage item; the pin glyph is the only sign of it.
  return (
    <Pressable
      onPress={onTogglePin}
      accessibilityRole="checkbox"
      accessibilityLabel={usageWindowRowLabel({
        pinLabel,
        value,
        trailing: datapoints.filter(Boolean).join(" · "),
      })}
      accessibilityState={accessibilityState}
      aria-checked={pinned}
      style={styles.row}
      testID={pinTestID}
    >
      {({ hovered }: { hovered?: boolean }) => (
        <WindowRowContent
          {...content}
          highlight={highlightStyle(pinned, Boolean(hovered))}
          pinnable
        />
      )}
    </Pressable>
  );
}

function WindowRowContent({
  highlight,
  label,
  value,
  datapoints,
  percent,
  tone,
  pinnable,
  pinned,
  selected,
}: {
  highlight: StyleProp<ViewStyle>;
  label: string;
  value: string;
  datapoints: readonly (string | null)[];
  percent: number;
  tone: UsageTone;
  pinnable: boolean;
  pinned: boolean;
  selected?: boolean;
}) {
  return (
    <>
      <View style={highlight} pointerEvents="none" />
      <View style={styles.labelRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
        {pinnable ? <UsagePinGlyph pinned={pinned} /> : null}
        {selected !== undefined ? (
          <View style={styles.pin} testID={selected ? "usage-composer-selected" : undefined}>
            {selected ? <ThemedCheck size={12} uniProps={checkColor} /> : null}
          </View>
        ) : null}
      </View>
      <UsageMeter percent={percent} tone={tone} />
      <UsageDatapointLine datapoints={datapoints} />
    </>
  );
}

interface PaceDisplay {
  label: string | null;
  tone: UsageTone;
}

function formatPace(
  pace: ReturnType<typeof usagePace>,
  now: number,
  t: TFunction,
): PaceDisplay | null {
  switch (pace.kind) {
    case "reached":
      return { label: t("providerUsage.timing.limitReached"), tone: "danger" };
    case "runsOut": {
      const label =
        Date.parse(pace.at) <= now
          ? t("providerUsage.timing.mayHaveRunOut")
          : formatRunsOutLabel(pace.at, now, t);
      return label ? { label, tone: "danger" } : null;
    }
    case "tight":
      return { label: null, tone: "warning" };
    case "onTrack":
      return { label: null, tone: "default" };
    case "unknown":
      return null;
  }
}

const ThemedPin = withUnistyles(Pin);
const ThemedCheck = withUnistyles(Check);
const checkColor = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

function UsagePinGlyph({ pinned }: { pinned: boolean }) {
  const { t } = useTranslation();
  const iconMapping = useMemo(
    () => (theme: { colors: { foreground: string; foregroundMuted: string } }) => ({
      color: theme.colors.foregroundMuted,
      fill: pinned ? theme.colors.foregroundMuted : "none",
    }),
    [pinned],
  );
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <View
          style={styles.pin}
          testID={pinned ? "usage-pin-glyph-pinned" : "usage-pin-glyph-unpinned"}
        >
          <ThemedPin size={12} uniProps={iconMapping} />
        </View>
      </TooltipTrigger>
      <TooltipContent side="top">
        <Text style={styles.tooltipText}>
          {pinned ? t("providerUsage.unpin") : t("providerUsage.pin")}
        </Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    gap: 3,
    // The highlight bleeds into the card padding so the label and bar stay on the card's rail.
    marginHorizontal: -theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1.5],
    // Its own stacking context, so the highlight layer paints above the card and below the text.
    zIndex: 0,
  },
  highlightNone: { display: "none" },
  highlightPinned: {
    ...StyleSheet.absoluteFillObject,
    zIndex: -1,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  // The pinned surface at half strength: a separate layer, so the text keeps full opacity.
  highlightHovered: {
    ...StyleSheet.absoluteFillObject,
    zIndex: -1,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
    opacity: theme.opacity[50],
  },
  pin: { width: 12, alignItems: "center" },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  label: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  value: {
    flexShrink: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
}));
