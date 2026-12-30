import { Orb } from "react-native-magic-orb";
import type { OrbRendererProps } from "./orb-renderer-props";

/**
 * The phone's orb: react-native-magic-orb (MIT, Copyright (c) 2026 Ungkarl), a Skia shader driven by
 * Reanimated. Amble stops the frame loop itself (`paused`) for a hidden panel, a reduced-motion
 * setting or an orb that does not hold the lease, so the package's own reduce-motion slowdown is off.
 */
export function OrbRenderer({ colors, size, animated, speed = 1 }: OrbRendererProps) {
  return (
    <Orb
      colors={colors as unknown as [string, string, ...string[]]}
      size={size}
      speed={speed}
      paused={!animated}
      reduceMotion="never"
    />
  );
}
