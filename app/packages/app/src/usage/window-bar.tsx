// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { TFunction } from "i18next";
import Check from "lucide-react-native/icons/check";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import {
  formatDisplayPct,
  formatProviderUsageLabel,
  formatResetLabel,
  formatResetTime,
  formatRunsOutLabel,
} from "./format";
import { UsageMeter } from "./meter";
import { displayPercent, usagePinRowLabel } from "./model";
import { usageLowLimit, usagePace, usagePaceMarker } from "./pace";
import { UsagePinGlyph, UsagePinRow, type UsagePinProps } from "./pin-row";
import { UsageDatapointLine } from "./datapoint-line";
import type { UsageDisplayAs } from "./preferences";
import { windowTone } from "./tone";
import type { UsageTone, UsageWindow } from "./types";
import { useRelativeTimeTick } from "./use-relative-time-tick";

export function UsageWindowBar({
  window,
  displayAs,
  selection,
  retained = false,
  forecastAt,
  ...pin
}: UsagePinProps & {
  retained?: boolean;
  forecastAt: string | null;
  window: UsageWindow;
  displayAs: UsageDisplayAs;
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
  const even = usagePaceMarker(window, forecastAt, now);
  const overPct = even ? Math.round(even.overPct) : 0;
  const overPace =
    overPct >= 1
      ? t("providerUsage.timing.overPace", {
          defaultValue: "{{percent}}% over pace",
          percent: overPct,
        })
      : null;
  const low = usageLowLimit(window, forecastAt, now);
  // A run-out forecast and a spent limit already have their own words.
  const lowLabel =
    low?.kind === "low" && low.remainingPct > 0
      ? t("providerUsage.timing.lowLimit", { defaultValue: "Low limit" })
      : null;
  const datapoints = [lowLabel, countdown, exactTime, forecast?.label ?? null, overPace];
  const content = {
    label: formatProviderUsageLabel(window.id, window.label, t),
    value,
    datapoints,
    percent: shownPct ?? 0,
    tone: low?.kind === "low" ? "danger" : (forecast?.tone ?? windowTone(window)),
    // The bar fills with what is shown, so the marker flips with the used/remaining preference.
    marker: even ? (displayAs === "used" ? even.elapsedPct : 100 - even.elapsedPct) : undefined,
  };
  const selectionState = useMemo(() => ({ selected: selection?.selected }), [selection?.selected]);
  if (selection) {
    return (
      <PressHighlight
        onPress={selection.onSelect}
        accessibilityRole="button"
        accessibilityState={selectionState}
        accessibilityLabel={usagePinRowLabel({
          pinLabel: selection.label,
          value,
          trailing: [lowLabel, countdown, exactTime, overPace].filter(Boolean).join(" · "),
        })}
        aria-pressed={selection.selected}
        style={styles.selectionRow}
        testID={pin.pinTestID}
      >
        <WindowRowContent
          {...content}
          pinnable={false}
          pinned={false}
          selected={selection.selected}
        />
      </PressHighlight>
    );
  }
  return (
    <UsagePinRow pin={pin} value={value} trailing={datapoints.filter(Boolean).join(" · ")}>
      <WindowRowContent {...content} pinnable={pin.pinnable} pinned={pin.pinned} />
    </UsagePinRow>
  );
}

function WindowRowContent({
  label,
  value,
  datapoints,
  percent,
  tone,
  marker,
  pinnable,
  pinned,
  selected,
}: {
  label: string;
  value: string;
  datapoints: readonly (string | null)[];
  percent: number;
  tone: UsageTone;
  marker?: number;
  pinnable: boolean;
  pinned: boolean;
  selected?: boolean;
}) {
  return (
    <>
      <View style={styles.labelRow}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.value} numberOfLines={1}>
          {value}
        </Text>
        {pinnable ? <UsagePinGlyph pinned={pinned} /> : null}
        {selected !== undefined ? (
          <View style={styles.check} testID={selected ? "usage-composer-selected" : undefined}>
            {selected ? <ThemedCheck size={12} uniProps={checkColor} /> : null}
          </View>
        ) : null}
      </View>
      <UsageMeter percent={percent} tone={tone} marker={marker} />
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

const ThemedCheck = withUnistyles(Check);
const checkColor = (theme: { colors: { foregroundMuted: string } }) => ({
  color: theme.colors.foregroundMuted,
});

const styles = StyleSheet.create((theme) => ({
  selectionRow: { gap: 3, paddingVertical: theme.spacing[1.5] },
  check: { width: 12, alignItems: "center" },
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
