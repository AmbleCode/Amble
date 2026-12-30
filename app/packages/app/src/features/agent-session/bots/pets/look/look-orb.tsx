// The Bot orb: the look Amble draws a Bot as (formerly the gradient ball). The phone draws the
// shader from react-native-magic-orb (MIT, Copyright (c) 2026 Ungkarl, github.com/Ungkarl/
// react-native-magic-orb) through Skia and Reanimated; web and desktop draw the same shader with
// WebGL (orb-shader.ts). The colours are the person's gradient choice or the Bot's seeded palette,
// so a Bot looks the same in light and dark. Only one orb in a window moves at a time (the largest
// one), and an orb holds still for reduced motion, a hidden app or a retained panel that is not
// showing. The state is also written in words by the screens that show it. Modified by Amble.
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  createAnimatedComponent,
  useAnimatedStyle,
  type SharedValue,
} from "react-native-reanimated";
import { useIndicatorMotion } from "@/components/indicator-motion";
import type { PetState } from "../pet-sheet";
import type { BallColors } from "./bot-look";
import { useOrbLease } from "./orb-lease";
import { OrbRenderer } from "./orb-renderer";

const AnimatedView = createAnimatedComponent(View);

/** At this size and below an orb is drawn still: a long roster must not run a loop per row. */
export const STATIC_MAX_SIZE = 32;

/** The shader paints its glow out to the canvas edge; the visible ring is about this share of it. */
const CANVAS_SCALE = 1.2;

/** Steady states that call for a ring. The roster also says these in words. */
const RING: Partial<Record<PetState, string>> = {
  run: "#3B82F6",
  waiting: "#D9A23C",
  failed: "#D64545",
};

const WORKING_SPEED = 1.7;

/**
 * The orb sits on its own dark surface (ADR-0464), so its light reads the same on a light or a dark
 * page. The disc fills the dark core and stops at the ring; the glow spills past it.
 */
const SURFACE_SHARE = 0.8;
const SURFACE_COLOR = "#0A0A12";

export function LookOrb({
  colors,
  size,
  state,
  still = false,
  voiceLevel,
}: {
  colors: BallColors;
  size: number;
  /** Kept so callers pass the Bot id; the orb's shape comes from its colours. */
  seed?: string;
  state?: PetState;
  /** Hold the resting frame: picker tiles and small icons in long lists. */
  still?: boolean;
  /** Live voice amplitude (0-1) during a call; swells the orb with speech. */
  voiceLevel?: SharedValue<number>;
}) {
  const motion = useIndicatorMotion();
  const stillState = state === "waiting" || state === "failed";
  const wantsToMove = !still && motion === "moving" && !stillState && size > STATIC_MAX_SIZE;
  const animated = useOrbLease(wantsToMove, size);
  const ring = state ? RING[state] : undefined;
  const canvas = Math.round(size * CANVAS_SCALE);
  const swell = useAnimatedStyle(() => {
    const voice = Math.max(0, Math.min(1, voiceLevel?.value ?? 0));
    return { transform: [{ scale: 1 + voice * 0.14 }] };
  }, [voiceLevel]);
  return (
    <AnimatedView
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no"
      testID="bot-orb"
      style={[styles.root, { width: size, height: size }, swell]}
    >
      <View
        pointerEvents="none"
        testID="bot-orb-surface"
        style={[
          styles.surface,
          {
            width: Math.round(size * SURFACE_SHARE),
            height: Math.round(size * SURFACE_SHARE),
            borderRadius: size,
            backgroundColor: SURFACE_COLOR,
          },
        ]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.canvas,
          { width: canvas, height: canvas, left: (size - canvas) / 2, top: (size - canvas) / 2 },
        ]}
      >
        <OrbRenderer
          colors={colors}
          size={canvas}
          animated={animated}
          speed={state === "run" ? WORKING_SPEED : 1}
        />
      </View>
      {ring ? (
        <View
          pointerEvents="none"
          testID="bot-orb-ring"
          style={[
            styles.ring,
            {
              width: Math.round(size * 0.9),
              height: Math.round(size * 0.9),
              borderRadius: size / 2,
              borderWidth: Math.max(2, Math.round(size / 16)),
              borderColor: ring,
            },
          ]}
        />
      ) : null}
    </AnimatedView>
  );
}

const styles = StyleSheet.create(() => ({
  root: { alignItems: "center", justifyContent: "center", overflow: "visible" },
  surface: { position: "absolute" },
  canvas: { position: "absolute", alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", opacity: 0.9 },
}));
