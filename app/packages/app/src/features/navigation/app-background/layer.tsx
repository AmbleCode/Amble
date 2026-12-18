// Draws what Settings > Appearance > Background picked. Hermes Conduit swaps one CSS canvas colour
// for the pick; Amble's screens each paint their own surface and it also runs on phones, so the
// pick is one layer blended over the app: in a dark theme it can only lighten what is darker than
// it, in a light theme only darken what is lighter, and text keeps its theme colour.
import { useSyncExternalStore } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { dotsRepository } from "@/features/agent-session/bots/device-store";
import type { Dot } from "@/features/agent-session/bots/model";
import { glowForBot, isApplied, withoutPicture, type Background } from "./background";
import type { Mode } from "./contrast";
import { useBackgroundStore } from "./store";

/** A CSS gradient angle as SVG end points in the unit square. */
export function gradientLine(angle: number) {
  const radians = (angle * Math.PI) / 180;
  const [x, y] = [Math.sin(radians), -Math.cos(radians)];
  const half = (Math.abs(x) + Math.abs(y)) / 2;
  return { x1: 0.5 - x * half, y1: 0.5 - y * half, x2: 0.5 + x * half, y2: 0.5 + y * half };
}

export function BackgroundFill({
  background,
  mode,
  glow = background.glow,
}: {
  background: Background;
  mode: Mode;
  /** The active Bot's glow when it has one; defaults to the background's own glow. */
  glow?: string;
}) {
  if (background.kind === "solid")
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: background.solid[mode].color }]} />
    );
  if (background.kind === "gradient") {
    const { from, to, angle } = background.gradient[mode];
    return (
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="amble-background-gradient" {...gradientLine(angle)}>
            <Stop offset="0" stopColor={from} />
            <Stop offset="1" stopColor={to} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#amble-background-gradient)" />
      </Svg>
    );
  }
  if (background.kind === "glow")
    return (
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="amble-background-glow" cx="0.5" cy="0" rx="0.9" ry="0.75">
            <Stop offset="0" stopColor={glow} stopOpacity="1" />
            <Stop offset="1" stopColor={glow} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#amble-background-glow)" />
      </Svg>
    );
  return null;
}

/** How strong the glow is drawn. */
const GLOW_OPACITY = 0.18;

export function layerOpacity(background: Background): number {
  if (background.kind === "glow") return GLOW_OPACITY;
  if (background.kind === "picture") return (100 - background.picture.dim) / 100;
  return 1;
}

function selectActiveBot(): Dot | null {
  const snapshot = dotsRepository.getSnapshot();
  if (!snapshot.ready || !snapshot.data.selectedDotId) return null;
  return snapshot.data.dots.find((dot) => dot.id === snapshot.data.selectedDotId) ?? null;
}

function useActiveBot(): Dot | null {
  return useSyncExternalStore(dotsRepository.subscribe, selectActiveBot, () => null);
}

function Layer({ mode }: { mode: Mode }) {
  const background = useBackgroundStore((state) => state.background);
  const update = useBackgroundStore((state) => state.update);
  const activeBot = useActiveBot();
  if (!isApplied(background, mode)) return null;
  const { picture } = background;
  return (
    <View
      testID="app-background-layer"
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.layer,
        { opacity: layerOpacity(background), mixBlendMode: mode === "dark" ? "lighten" : "darken" },
      ]}
    >
      {background.kind === "picture" ? (
        <Image
          source={{ uri: picture.uri }}
          resizeMode="cover"
          blurRadius={picture.blur}
          style={styles.picture}
          onError={() => update(withoutPicture(background))}
        />
      ) : (
        <BackgroundFill
          background={background}
          mode={mode}
          glow={background.kind === "glow" ? glowForBot(background, activeBot) : undefined}
        />
      )}
    </View>
  );
}

const ThemedLayer = withUnistyles(Layer, (theme) => ({ mode: theme.colorScheme as Mode }));

/** Mounted once, after the app's screens. */
export function AppBackgroundLayer() {
  return <ThemedLayer />;
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
    overflow: "hidden",
  },
  picture: { width: "100%", height: "100%" },
});
