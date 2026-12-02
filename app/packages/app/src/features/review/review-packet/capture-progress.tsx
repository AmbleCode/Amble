import { useCallback, useEffect, useState } from "react";
import { Animated, Easing, View, type LayoutChangeEvent } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";

const SEGMENT_RATIO = 0.35;

/** Indeterminate bar shown while a capture is running. */
export function CaptureProgress({ label }: { label: string }) {
  const [width, setWidth] = useState(0);
  const [offset] = useState(() => new Animated.Value(0));
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (!width || reduceMotion) return undefined;
    offset.setValue(0);
    const loop = Animated.loop(
      Animated.timing(offset, {
        toValue: 1,
        duration: 1200,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [offset, reduceMotion, width]);
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const segment = width * SEGMENT_RATIO;
  const translateX = offset.interpolate({
    inputRange: [0, 1],
    outputRange: [-segment, width],
  });
  return (
    <View
      style={styles.track}
      onLayout={handleLayout}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      testID="review-packet-capture-progress"
    >
      {reduceMotion ? (
        // A static full bar still reads as "working" without a looping animation.
        <View style={styles.segment} />
      ) : (
        <Animated.View style={[styles.segment, { width: segment, transform: [{ translateX }] }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  track: {
    height: theme.spacing[1],
    width: "100%",
    overflow: "hidden",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  segment: {
    height: "100%",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.accent,
  },
}));
