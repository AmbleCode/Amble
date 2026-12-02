import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

interface ProgressWheelProps {
  percent: number;
  size?: number;
  color?: string;
  testID?: string;
}

const WHEEL_STROKE_WIDTH = 2;

function ProgressWheel({ percent, size = 14, color = "#ffffff", testID }: ProgressWheelProps) {
  const clamped = Math.min(100, Math.max(0, percent));
  const center = size / 2;
  const radius = (size - WHEEL_STROKE_WIDTH) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <View
      style={[styles.container, { width: size, height: size }]}
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={styles.svg}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={color}
          strokeOpacity={0.3}
          strokeWidth={WHEEL_STROKE_WIDTH}
        />
        <Circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={WHEEL_STROKE_WIDTH}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </Svg>
    </View>
  );
}

const ThemedProgressWheel = withUnistyles(ProgressWheel);

const progressWheelColor = (theme: Theme) => ({ color: theme.colors.accentForeground });

export function UpdateProgressWheel({
  percent,
  size,
  testID,
}: {
  percent: number;
  size?: number;
  testID?: string;
}) {
  return (
    <ThemedProgressWheel
      percent={percent}
      size={size}
      testID={testID}
      uniProps={progressWheelColor}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
  svg: {
    transform: [{ rotate: "-90deg" }],
  },
});
