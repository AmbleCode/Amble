import { useMemo, type ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import type { Segment } from "./segments";
import { useWindowSegments } from "./use-window-segments";

const styles = StyleSheet.create({
  fill: { flex: 1 },
});

function paneStyle(segment: Segment): ViewStyle {
  return {
    position: "absolute",
    overflow: "hidden",
    left: segment.x,
    top: segment.y,
    width: segment.width,
    height: segment.height,
  };
}

/**
 * Puts one pane on each screen and keeps content out of the hinge. On a single screen it shows
 * `single`, or both panes stacked when none is given.
 */
export function SplitLayout({
  panes,
  single,
}: {
  panes: [ReactNode, ReactNode];
  single?: ReactNode;
}) {
  const { segments, split } = useWindowSegments();
  const paneStyles = useMemo(() => segments.slice(0, 2).map(paneStyle), [segments]);
  if (!split) {
    return (
      <View style={styles.fill}>
        {single ?? (
          <View style={styles.fill}>
            {panes[0]}
            {panes[1]}
          </View>
        )}
      </View>
    );
  }
  return (
    <View style={styles.fill} testID="split-layout">
      {paneStyles.map((style, index) => (
        <View key={`${style.left}:${style.top}`} testID={`split-pane-${index}`} style={style}>
          {panes[index]}
        </View>
      ))}
    </View>
  );
}
