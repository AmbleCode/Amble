// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { clampPct } from "./format";
import type { UsageTone } from "./types";

function fillToneStyle(tone: UsageTone) {
  switch (tone) {
    case "warning":
      return styles.fillWarning;
    case "danger":
      return styles.fillDanger;
    default:
      return styles.fillOk;
  }
}

/**
 * A window's share as a bar, coloured by its tone. `quiet` fills it with a surface colour instead,
 * for summaries where a row of coloured bars would be noise. The caller sizes the track.
 */
export function UsageMeter({
  percent,
  tone,
  quiet = false,
  style,
  marker,
}: {
  percent: number;
  tone: UsageTone;
  quiet?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Percent along the track to draw a tick at, such as where even use would be. */
  marker?: number;
}) {
  const markerStyle = useMemo<StyleProp<ViewStyle>>(
    () => (marker === undefined ? null : [styles.marker, { left: `${clampPct(marker)}%` }]),
    [marker],
  );
  const fillWidth = clampPct(percent);
  const fillStyle = useMemo<StyleProp<ViewStyle>>(
    () => [styles.fill, quiet ? styles.fillQuiet : fillToneStyle(tone), { width: `${fillWidth}%` }],
    [fillWidth, quiet, tone],
  );
  return (
    <View style={[styles.track, style]}>
      <View style={fillStyle} />
      {marker !== undefined ? <View style={markerStyle} testID="usage-pace-marker" /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.surface3,
    overflow: "hidden",
  },
  marker: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    marginLeft: -1,
    backgroundColor: theme.colors.foreground,
  },
  // Follows the track, so a caller that sizes the track sizes the bar.
  fill: {
    height: "100%",
    borderRadius: theme.borderRadius.full,
  },
  fillQuiet: {
    backgroundColor: theme.colors.surface4,
  },
  fillOk: {
    backgroundColor: theme.colors.statusSuccess,
  },
  fillWarning: {
    backgroundColor: theme.colors.statusWarning,
  },
  fillDanger: {
    backgroundColor: theme.colors.statusDanger,
  },
}));
