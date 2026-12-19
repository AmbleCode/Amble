import { useMemo } from "react";
import { View } from "react-native";
import { DotMascot } from "../../mascot";

/**
 * A Bot's face: its gradient ball or pet, as the person chose for it (`DESIGN.md` §4). `seed` is
 * the Bot's id, which seeds the default ball's palette. The look shows on its own whether the Bot
 * is working, so `state` is accepted for shared screens and not needed.
 */
export function BotFace({
  seed,
  name,
  size = 40,
}: {
  seed: string;
  name: string;
  size?: number;
  state?: "idle" | "working";
}) {
  const box = useMemo(() => ({ width: size, height: size }), [size]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={name} style={box}>
      <DotMascot identity={seed} size={size} />
    </View>
  );
}

/** The name shared screens use for a Bot's face. */
export const BotOrb = BotFace;
