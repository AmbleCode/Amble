// The Bot gradient ball. Adapted from OpenBot (MIT, Copyright (c) 2026 CopilotKit,
// github.com/CopilotKit/OpenBot, upstream revision 1348fc64834d249a711eb61d65c734ff38500386):
// app/src/components/agents/bot-orb.tsx and app/src/lib/orb-palette.ts (seeded palettes). The
// layered sphere (sweep, hot spot, light, rim, foot glow, fold tilt) also follows OpenBot's current
// BotOrb; Amble draws the folds procedurally in SVG and adds slow inner currents, breathing and a
// halo so a Bot's ball feels alive at larger sizes, with no image asset. The hairline rim treatment
// was also reviewed against Hermes Agent's AgentOrb (apps/desktop/src/components/ui/agent-orb.css,
// MIT, Copyright (c) 2025 Nous Research). Reduced motion and hidden views hold still. Modified by
// Amble.
import { useEffect, useId } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import {
  cancelAnimation,
  createAnimatedComponent,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useIndicatorMotion } from "@/components/indicator-motion";
import type { PetState } from "../pet-sheet";
import type { BallColors } from "./bot-look";

const AnimatedView = createAnimatedComponent(View);

/**
 * At this size and below a resting ball is drawn still (OpenBot's static-orb threshold): a long
 * roster must not run a loop per row. Larger balls, and a working Bot's ball, breathe and drift.
 */
const STATIC_MAX_SIZE = 32;

/** Steady states that call for a ring. The roster also says these in words. */
const RING: Partial<Record<PetState, string>> = {
  run: "#3B82F6",
  waiting: "#D9A23C",
  failed: "#D64545",
};

const IDLE_FLOW_SECONDS = 12;
const WORKING_FLOW_SECONDS = 5.6;
const IDLE_BREATH_SECONDS = 5.4;
const WORKING_BREATH_SECONDS = 2.6;

/** How far a seed's folds turn, so two Bots of one palette still read apart. */
const MAX_FOLD_TILT = 9;

function ballHash(seed: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function foldTilt(seed: string): number {
  if (!seed) return 0;
  const unit = (ballHash(seed) % 2001) / 1000 - 1;
  return Number((unit * MAX_FOLD_TILT).toFixed(2));
}

function BackdropDefs({
  id,
  colors,
  light,
  middle,
  deep,
}: {
  id: string;
  colors: BallColors;
  light: string;
  middle: string;
  deep: string;
}) {
  const baseStops = colors.length === 3 ? [0, 0.52, 1] : [0, 1];
  return (
    <>
      <RadialGradient id={`${id}-base`} cx="0.32" cy="0.26" r="0.92">
        {colors.map((color, index) => (
          <Stop
            key={`${baseStops[index] ?? 1}-${color}`}
            offset={baseStops[index] ?? 1}
            stopColor={color}
            stopOpacity="1"
          />
        ))}
      </RadialGradient>
      <LinearGradient id={`${id}-fold-a`} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor={light} stopOpacity="0" />
        <Stop offset="0.3" stopColor={light} stopOpacity="0.62" />
        <Stop offset="0.52" stopColor="#FFFFFF" stopOpacity="0.3" />
        <Stop offset="0.76" stopColor={deep} stopOpacity="0.38" />
        <Stop offset="1" stopColor={deep} stopOpacity="0" />
      </LinearGradient>
      <LinearGradient id={`${id}-fold-b`} x1="1" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={middle} stopOpacity="0" />
        <Stop offset="0.34" stopColor={middle} stopOpacity="0.56" />
        <Stop offset="0.62" stopColor="#FFFFFF" stopOpacity="0.2" />
        <Stop offset="1" stopColor={light} stopOpacity="0" />
      </LinearGradient>
      <RadialGradient id={`${id}-glow`} cx="0.5" cy="0.98" r="0.64">
        <Stop offset="0" stopColor={light} stopOpacity="0.72" />
        <Stop offset="0.48" stopColor={middle} stopOpacity="0.26" />
        <Stop offset="1" stopColor={deep} stopOpacity="0" />
      </RadialGradient>
      <LinearGradient id={`${id}-shade`} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#000000" stopOpacity="0" />
        <Stop offset="0.56" stopColor="#000000" stopOpacity="0" />
        <Stop offset="0.82" stopColor="#000000" stopOpacity="0.12" />
        <Stop offset="1" stopColor="#000000" stopOpacity="0.34" />
      </LinearGradient>
    </>
  );
}

function BackdropShapes({ id, tilt }: { id: string; tilt: number }) {
  return (
    <>
      <Rect width="100" height="100" fill={`url(#${id}-base)`} />
      <G opacity="0.86" transform={`rotate(${tilt} 50 50)`}>
        <Path
          d="M -14 78 C 14 98 42 84 56 62 C 68 43 84 24 114 8"
          fill="none"
          stroke={`url(#${id}-fold-a)`}
          strokeWidth="27"
          strokeLinecap="round"
        />
        <Path
          d="M -8 32 C 12 42 26 34 38 22 C 50 10 68 2 108 10"
          fill="none"
          stroke={`url(#${id}-fold-b)`}
          strokeWidth="17"
          strokeLinecap="round"
          opacity="0.78"
        />
        <Path
          d="M 10 108 C 30 88 48 74 66 62 C 84 50 98 32 106 20"
          fill="none"
          stroke={`url(#${id}-fold-a)`}
          strokeWidth="21"
          strokeLinecap="round"
          opacity="0.62"
        />
        <Path
          d="M -8 62 C 16 68 36 60 52 46 C 66 34 84 26 108 28"
          fill="none"
          stroke={`url(#${id}-fold-b)`}
          strokeWidth="12"
          strokeLinecap="round"
          opacity="0.55"
        />
      </G>
      <Rect width="100" height="100" fill={`url(#${id}-glow)`} />
      <Rect width="100" height="100" fill={`url(#${id}-shade)`} />
    </>
  );
}

function LensDefs({ id, deep }: { id: string; deep: string }) {
  return (
    <>
      <RadialGradient id={`${id}-hot`} cx="0.26" cy="0.2" r="0.64">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.72" />
        <Stop offset="0.34" stopColor="#FFFFFF" stopOpacity="0.25" />
        <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
      </RadialGradient>
      <RadialGradient id={`${id}-spec`} cx="0.5" cy="0.5" r="0.5">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.86" />
        <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.34" />
        <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
      </RadialGradient>
      <LinearGradient id={`${id}-rim`} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.9" />
        <Stop offset="0.34" stopColor="#FFFFFF" stopOpacity="0.35" />
        <Stop offset="0.64" stopColor={deep} stopOpacity="0.15" />
        <Stop offset="1" stopColor="#000000" stopOpacity="0.38" />
      </LinearGradient>
    </>
  );
}

function LensShapes({ id }: { id: string }) {
  return (
    <>
      <Rect width="100" height="100" fill={`url(#${id}-hot)`} />
      <Ellipse
        cx="31"
        cy="23"
        rx="22"
        ry="12"
        fill={`url(#${id}-spec)`}
        transform="rotate(-32 31 23)"
      />
      <Ellipse
        cx="28"
        cy="21"
        rx="6.2"
        ry="3.2"
        fill="#FFFFFF"
        fillOpacity="0.42"
        transform="rotate(-32 28 21)"
      />
      <Circle cx="50" cy="50" r="49" fill="none" stroke={`url(#${id}-rim)`} strokeWidth="2.4" />
    </>
  );
}

/** A soft aura around a live ball, so its light spills past the rim. */
function HaloLayer({
  id,
  size,
  light,
  middle,
  breath,
}: {
  id: string;
  size: number;
  light: string;
  middle: string;
  breath: SharedValue<number>;
}) {
  const haloStyle = useAnimatedStyle(
    () => ({
      opacity: 0.5 + breath.value * 0.36,
      transform: [{ scale: 1 + breath.value * 0.1 }],
    }),
    [breath],
  );
  const extent = Math.round(size * 1.5);
  return (
    <AnimatedView
      pointerEvents="none"
      testID="bot-gradient-ball-halo"
      style={[
        styles.halo,
        {
          width: extent,
          height: extent,
          left: (size - extent) / 2,
          top: (size - extent) / 2,
        },
        haloStyle,
      ]}
    >
      <Svg width={extent} height={extent} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`${id}-halo`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={middle} stopOpacity="0" />
            <Stop offset="0.58" stopColor={middle} stopOpacity="0" />
            <Stop offset="0.72" stopColor={middle} stopOpacity="0.46" />
            <Stop offset="0.86" stopColor={light} stopOpacity="0.18" />
            <Stop offset="1" stopColor={light} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx="50" cy="50" r="49" fill={`url(#${id}-halo)`} />
      </Svg>
    </AnimatedView>
  );
}

/** Slow inner colour currents, turning and breathing beneath the glass. */
function FlowLayer({
  id,
  size,
  light,
  middle,
  deep,
  spin,
  breath,
  voiceLevel,
}: {
  id: string;
  size: number;
  light: string;
  middle: string;
  deep: string;
  spin: SharedValue<number>;
  breath: SharedValue<number>;
  voiceLevel?: SharedValue<number>;
}) {
  const flowStyle = useAnimatedStyle(() => {
    const voice = Math.max(0, Math.min(1, voiceLevel?.value ?? 0));
    return {
      opacity: Math.min(1, 0.78 + breath.value * 0.2 + voice * 0.14),
      transform: [
        { rotate: `${spin.value * 360}deg` },
        { scale: 1 + breath.value * 0.06 + voice * 0.18 },
      ],
    };
  }, [spin, breath, voiceLevel]);
  return (
    <AnimatedView
      pointerEvents="none"
      testID="bot-gradient-ball-flow"
      style={[StyleSheet.absoluteFill, flowStyle]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id={`${id}-flow-a`} cx="0.82" cy="0.18" r="0.6">
            <Stop offset="0" stopColor={light} stopOpacity="0.95" />
            <Stop offset="0.36" stopColor={middle} stopOpacity="0.6" />
            <Stop offset="0.72" stopColor={middle} stopOpacity="0.16" />
            <Stop offset="1" stopColor={deep} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`${id}-flow-b`} cx="0.18" cy="0.82" r="0.56">
            <Stop offset="0" stopColor={deep} stopOpacity="0.78" />
            <Stop offset="0.4" stopColor={middle} stopOpacity="0.42" />
            <Stop offset="0.76" stopColor={light} stopOpacity="0.12" />
            <Stop offset="1" stopColor={light} stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id={`${id}-flow-core`} cx="0.5" cy="0.46" r="0.46">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.7" />
            <Stop offset="0.32" stopColor={light} stopOpacity="0.48" />
            <Stop offset="0.68" stopColor={middle} stopOpacity="0.16" />
            <Stop offset="1" stopColor={middle} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${id}-flow-a)`} />
        <Rect width="100" height="100" fill={`url(#${id}-flow-b)`} />
        <Circle cx="50" cy="50" r="38" fill={`url(#${id}-flow-core)`} />
      </Svg>
    </AnimatedView>
  );
}

/**
 * The animated gradient ball a Bot is drawn as. Its colours are artwork (the person's gradient
 * choice or the Bot's seeded palette), so a Bot looks the same in light and dark. Motion runs on
 * the UI thread through shared values, never React state, and stops for reduced motion, a hidden
 * app or a retained panel that is not showing.
 */
export function GradientBall({
  colors,
  size,
  seed,
  state,
  still = false,
  voiceLevel,
}: {
  colors: BallColors;
  size: number;
  /** Deterministic fold angle and drift. Defaults to the palette so picker previews match their preset. */
  seed?: string;
  state?: PetState;
  /** Hold the resting frame: picker tiles and small icons in long lists. */
  still?: boolean;
  /** Live voice amplitude (0–1) during a call; swells the inner currents with speech. */
  voiceLevel?: SharedValue<number>;
}) {
  const motion = useIndicatorMotion();
  const stillState = state === "waiting" || state === "failed";
  const animate = !still && motion === "moving" && !stillState && size > STATIC_MAX_SIZE;
  const spin = useSharedValue(0);
  const breath = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(spin);
    cancelAnimation(breath);
    spin.value = 0;
    breath.value = 0;
    if (!animate) return;
    const flowDuration = (state === "run" ? WORKING_FLOW_SECONDS : IDLE_FLOW_SECONDS) * 1000;
    const breathDuration = (state === "run" ? WORKING_BREATH_SECONDS : IDLE_BREATH_SECONDS) * 1000;
    spin.value = withRepeat(
      withTiming(1, { duration: flowDuration, easing: Easing.linear }),
      -1,
      false,
    );
    breath.value = withRepeat(
      withTiming(1, { duration: breathDuration, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => {
      cancelAnimation(spin);
      cancelAnimation(breath);
    };
  }, [animate, state, spin, breath]);
  const ballStyle = useAnimatedStyle(
    () => ({
      transform: [{ scale: 1 + breath.value * (state === "run" ? 0.03 : 0.022) }],
    }),
    [breath, state],
  );
  const rawId = useId();
  const id = `bot-ball-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const light = colors[0];
  const middle = colors[1] ?? colors[0];
  const deep = colors[colors.length - 1] ?? colors[0];
  const tilt = foldTilt(seed ?? colors.join(","));
  const ring = state ? RING[state] : undefined;
  const radius = size / 2;
  return (
    <AnimatedView
      accessibilityElementsHidden
      importantForAccessibility="no"
      testID="bot-gradient-ball"
      style={[styles.root, { width: size, height: size }, ballStyle]}
    >
      {animate ? (
        <HaloLayer id={id} size={size} light={light} middle={middle} breath={breath} />
      ) : null}
      <View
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
        {animate ? (
          <>
            <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
              <Defs>
                <BackdropDefs id={id} colors={colors} light={light} middle={middle} deep={deep} />
              </Defs>
              <BackdropShapes id={id} tilt={tilt} />
            </Svg>
            <FlowLayer
              id={id}
              size={size}
              light={light}
              middle={middle}
              deep={deep}
              spin={spin}
              breath={breath}
              voiceLevel={voiceLevel}
            />
            <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
              <Defs>
                <LensDefs id={id} deep={deep} />
              </Defs>
              <LensShapes id={id} />
            </Svg>
          </>
        ) : (
          <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
            <Defs>
              <BackdropDefs id={id} colors={colors} light={light} middle={middle} deep={deep} />
              <LensDefs id={id} deep={deep} />
            </Defs>
            <BackdropShapes id={id} tilt={tilt} />
            <LensShapes id={id} />
          </Svg>
        )}
      </View>
    </AnimatedView>
  );
}

const styles = StyleSheet.create(() => ({
  root: { alignItems: "center", justifyContent: "center", overflow: "visible" },
  ball: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  halo: { position: "absolute" },
}));
