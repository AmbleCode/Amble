// The Bot gradient ball. Adapted from OpenBot (MIT, Copyright (c) 2026 CopilotKit,
// github.com/CopilotKit/OpenBot, upstream revision 1348fc64834d249a711eb61d65c734ff38500386):
// app/src/components/agents/bot-orb.tsx (still at avatar sizes, live above them),
// app/src/styles.css `.bot-orb-still` (a light-to-deep radial sphere with a highlight) and
// app/src/lib/orb-palette.ts (seeded palettes). Redrawn for React Native with react-native-svg and
// Reanimated; reduced motion and hidden views hold still. Modified by Amble.
import { useEffect, useId } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import {
  cancelAnimation,
  createAnimatedComponent,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useIndicatorMotion } from "@/components/indicator-motion";
import type { PetState } from "../pet-sheet";
import type { BallColors } from "./bot-look";

const AnimatedView = createAnimatedComponent(View);

/**
 * At this size and below a resting ball is drawn still (OpenBot's static-orb threshold): a long
 * roster must not run a loop per row. Larger balls, and a working Bot's ball, animate.
 */
const STATIC_MAX_SIZE = 32;

/** Steady states that call for a ring. The roster also says these in words. */
const RING: Partial<Record<PetState, string>> = {
  run: "#3B82F6",
  waiting: "#D9A23C",
  failed: "#D64545",
};

const SWEEP_SECONDS = 12;
const WORKING_SWEEP_SECONDS = 4.8;

/**
 * The animated gradient ball a Bot is drawn as. Its colours are artwork (the person's gradient
 * choice or the Bot's seeded palette), so a Bot looks the same in light and dark. Motion runs on
 * the UI thread through shared values, never React state, and stops for reduced motion, a hidden
 * app or a retained panel that is not showing.
 */
export function GradientBall({
  colors,
  size,
  state,
  still = false,
}: {
  colors: BallColors;
  size: number;
  state?: PetState;
  /** Hold the resting frame: picker tiles and small icons in long lists. */
  still?: boolean;
}) {
  const motion = useIndicatorMotion();
  const stillState = state === "waiting" || state === "failed";
  const animate = !still && motion === "moving" && !stillState && size > STATIC_MAX_SIZE;
  const rotation = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(rotation);
    rotation.value = 0;
    if (!animate) return;
    const duration = (state === "run" ? WORKING_SWEEP_SECONDS : SWEEP_SECONDS) * 1000;
    rotation.value = withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(rotation);
  }, [animate, state, rotation]);
  const sweepStyle = useAnimatedStyle(
    () => ({ transform: [{ rotate: `${rotation.value * 360}deg` }] }),
    [rotation],
  );
  const rawId = useId();
  const id = `bot-ball-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const stops = colors.length === 3 ? [0, 0.55, 1] : [0, 1];
  const ring = state ? RING[state] : undefined;
  const radius = size / 2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      testID="bot-gradient-ball"
      style={[
        styles.ball,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderWidth: ring ? Math.max(2, Math.round(size / 16)) : 0,
          borderColor: ring ?? "transparent",
        },
      ]}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id={`${id}-base`} cx="0.38" cy="0.34" r="0.76">
            {colors.map((color, index) => {
              const offset = stops[index] ?? 1;
              return (
                <Stop
                  key={`${offset}-${color}`}
                  offset={offset}
                  stopColor={color}
                  stopOpacity="1"
                />
              );
            })}
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id}-base)`} />
      </Svg>
      {animate ? (
        <AnimatedView pointerEvents="none" style={[StyleSheet.absoluteFill, sweepStyle]}>
          <Svg width={size} height={size}>
            <Defs>
              <LinearGradient id={`${id}-sweep`} x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor={colors[0]} stopOpacity="0" />
                <Stop offset="0.45" stopColor={colors[0]} stopOpacity="0.55" />
                <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0.32" />
                <Stop offset="0.65" stopColor={colors[0]} stopOpacity="0.2" />
                <Stop offset="1" stopColor={colors[0]} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id}-sweep)`} />
          </Svg>
        </AnimatedView>
      ) : null}
      <View
        pointerEvents="none"
        style={[
          styles.glint,
          {
            top: size * 0.13,
            left: size * 0.19,
            width: size * 0.36,
            height: size * 0.25,
            borderRadius: size * 0.18,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  ball: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  glint: { position: "absolute", backgroundColor: "#FFFFFF", opacity: 0.28 },
}));
