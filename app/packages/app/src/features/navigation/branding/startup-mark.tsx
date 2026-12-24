import { useEffect, useId, useMemo } from "react";
import { AppState, View } from "react-native";
import Svg, { Defs, Image, LinearGradient, Mask, Rect, Stop } from "react-native-svg";
import {
  createAnimatedComponent,
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { withUnistyles } from "react-native-unistyles";
import { AmbleLogo, AMBLE_SYMBOL_URI } from "./logo";

const AnimatedRect = createAnimatedComponent(Rect);
const CYCLE_MS = 3600;
const OVERLAY_STYLE = { position: "absolute", top: 0, left: 0 } as const;
const MASK_STYLE = { maskType: "alpha" } as const;

function SilverSheen({
  size,
  id,
  progress,
  color,
}: {
  size: number;
  id: string;
  progress: SharedValue<number>;
  color: string;
}) {
  const animatedProps = useAnimatedProps(
    () => ({
      // A 1.2-second pass, then 2.4 seconds at rest outside the mark.
      x: -50 + Math.min(progress.value * 3, 1) * 200,
    }),
    [progress],
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" testID="amble-loading-sheen">
      <Defs>
        <Mask
          id={`${id}-mask`}
          maskUnits="userSpaceOnUse"
          style={MASK_STYLE}
          x={0}
          y={0}
          width={100}
          height={100}
        >
          <Image href={AMBLE_SYMBOL_URI} width={100} height={100} />
        </Mask>
        <LinearGradient id={`${id}-silver`} x1="0%" y1="0%" x2="100%" y2="15%">
          <Stop offset="0" stopColor={color} stopOpacity={0} />
          <Stop offset="0.5" stopColor={color} stopOpacity={0.65} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <AnimatedRect
        testID="amble-sheen-sweep"
        animatedProps={animatedProps}
        y={0}
        width={38}
        height={100}
        fill={`url(#${id}-silver)`}
        mask={`url(#${id}-mask)`}
      />
    </Svg>
  );
}

// SVG stops must receive colors directly for native gradient extraction.
const ThemedSheen = withUnistyles(SilverSheen, (theme) => ({
  color: theme.colors.palette.zinc[theme.colorScheme === "light" ? 950 : 50],
}));

export function AmbleStartupMark({ size = 96 }: { size?: number }) {
  const sizeStyle = useMemo(() => ({ width: size, height: size }), [size]);
  const id = useId().replace(/:/g, "");
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    const update = () => {
      cancelAnimation(progress);
      progress.value = 0;
      const hidden = typeof document !== "undefined" && document.hidden;
      const background = AppState.currentState && AppState.currentState !== "active";
      if (!reducedMotion && !hidden && !background) {
        progress.value = withRepeat(
          withTiming(1, { duration: CYCLE_MS, easing: Easing.linear }),
          -1,
          false,
        );
      }
    };
    update();
    const subscription = AppState.addEventListener("change", update);
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", update);
    return () => {
      cancelAnimation(progress);
      subscription.remove();
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", update);
    };
  }, [progress, reducedMotion]);

  return (
    <View testID="amble-loading-mark" style={sizeStyle}>
      <AmbleLogo size={size} />
      {!reducedMotion && (
        <View
          style={OVERLAY_STYLE}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <ThemedSheen size={size} id={id} progress={progress} />
        </View>
      )}
    </View>
  );
}
