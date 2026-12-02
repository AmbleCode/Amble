import { Fragment, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Check } from "lucide-react-native";
import type { Theme } from "@/styles/theme";

const ThemedCheck = withUnistyles(Check);
const onAccent = (theme: Theme) => ({ color: theme.colors.accentForeground });

/**
 * Where the person is in the current flow. `current` past the last step marks
 * every step complete (for example after copying). Display only; the footer
 * owns navigation.
 */
export function BundleSteps({ steps, current }: { steps: readonly string[]; current: number }) {
  const position = Math.min(current, steps.length - 1);
  const accessibilityValue = useMemo(
    () => ({
      min: 1,
      max: steps.length,
      now: position + 1,
      text: `Step ${position + 1} of ${steps.length}: ${steps[position]}`,
    }),
    [steps, position],
  );
  return (
    <View
      style={styles.steps}
      accessibilityRole="progressbar"
      accessibilityValue={accessibilityValue}
      // React Native Web reads the aria props; native reads accessibilityValue.
      aria-valuemin={accessibilityValue.min}
      aria-valuemax={accessibilityValue.max}
      aria-valuenow={accessibilityValue.now}
      aria-valuetext={accessibilityValue.text}
      testID="session-bundle-steps"
    >
      {steps.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <Fragment key={label}>
            {index ? <View style={[styles.connector, index <= current && styles.reached]} /> : null}
            <View style={styles.step}>
              <View style={[styles.dot, (done || active) && styles.dotReached]}>
                {done ? (
                  <ThemedCheck size={10} strokeWidth={3} uniProps={onAccent} />
                ) : (
                  <Text style={[styles.number, active && styles.numberActive]}>{index + 1}</Text>
                )}
              </View>
              <Text
                style={[styles.label, (done || active) && styles.labelReached]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  steps: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[2],
  },
  step: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[2],
  },
  connector: {
    width: theme.spacing[4],
    height: 1,
    backgroundColor: theme.colors.surface3,
  },
  reached: { backgroundColor: theme.colors.accent },
  dot: {
    // Grows with enlarged interface text rather than clipping the number.
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    alignItems: "center",
    justifyContent: "center",
  },
  dotReached: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accent },
  number: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  numberActive: { color: theme.colors.accentForeground },
  label: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  labelReached: { color: theme.colors.foreground },
}));
