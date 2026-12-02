import { useMemo } from "react";
import { View } from "react-native";
import type { PetState } from "../pet-sheet";
import { ORB_PALETTE_COUNT } from "./bot-look";

/**
 * Eight fixed orb palettes: [body, highlight]. A Bot keeps its slot for life because the slot comes
 * from the Bot id. Colours are artwork (like the default characters), not theme tokens, so a Bot
 * looks the same in light and dark.
 */
export const ORB_PALETTES: readonly (readonly [string, string])[] = [
  ["#5b8def", "#b9d0ff"],
  ["#8b6fe0", "#d4c6ff"],
  ["#d46aa5", "#ffc4e1"],
  ["#e0745c", "#ffcdbd"],
  ["#d9a23c", "#ffe3a3"],
  ["#5fb26b", "#c3efc9"],
  ["#2fb0a6", "#b2ece6"],
  ["#6c7a96", "#cdd5e6"],
];

/** Steady states that call for a ring. The orb never animates, so reduced motion needs no special case. */
const RING: Partial<Record<PetState, string>> = {
  run: "#3b82f6",
  waiting: "#d9a23c",
  failed: "#d64545",
};

/**
 * The seeded orb look. It is a still shape: the state a Bot reports is drawn as a ring, and the
 * roster always says the same thing in words, so the ring is never the only signal.
 */
export function OrbMascot({
  paletteIndex,
  size,
  state,
}: {
  paletteIndex: number;
  size: number;
  state?: PetState;
}) {
  const [body, highlight] = ORB_PALETTES[paletteIndex % ORB_PALETTE_COUNT] ?? ORB_PALETTES[0]!;
  const ring = state ? RING[state] : undefined;
  const style = useMemo(
    () => ({
      width: size,
      height: size,
      borderRadius: size / 2,
      backgroundColor: body,
      borderWidth: ring ? Math.max(2, Math.round(size / 16)) : 0,
      borderColor: ring ?? "transparent",
      alignItems: "center" as const,
      justifyContent: "center" as const,
      overflow: "hidden" as const,
    }),
    [body, ring, size],
  );
  const glint = useMemo(
    () => ({
      position: "absolute" as const,
      top: size * 0.14,
      left: size * 0.2,
      width: size * 0.34,
      height: size * 0.24,
      borderRadius: size * 0.17,
      backgroundColor: highlight,
      opacity: 0.8,
    }),
    [highlight, size],
  );
  return (
    <View style={style} accessibilityElementsHidden importantForAccessibility="no">
      <View style={glint} />
    </View>
  );
}
