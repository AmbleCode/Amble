import { useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { useMascotChoice } from "./mascot-choice";
import { useMascotState } from "./mascot-status";
import {
  AnimatedPet,
  GradientBall,
  useBotLookSource,
  type DrawableBotLookId,
} from "@/features/agent-session/bots/pets";

const mascotSizes = { small: { width: 28, height: 28 }, normal: { width: 68, height: 68 } };
function mascotStyle(size: number | undefined, small: boolean) {
  if (size) return { width: size, height: size };
  return small ? mascotSizes.small : mascotSizes.normal;
}
export function DotMascot({
  identity,
  small = false,
  size,
  choice,
  look,
  still = false,
  voiceLevel,
}: {
  identity: string;
  small?: boolean;
  size?: number;
  /** An explicit saved choice; otherwise the bot's saved choice, then its default ball. */
  choice?: string;
  /** Draw with this look instead of the global one (the picker previews the Bot's own look). */
  look?: DrawableBotLookId;
  /** Hold the resting frame: for small icons in long lists. */
  still?: boolean;
  /** Live voice amplitude (0–1) during a call, forwarded to the gradient ball. */
  voiceLevel?: SharedValue<number>;
}) {
  const saved = useMascotChoice(identity);
  const chosen = choice ?? saved;
  const petState = useMascotState(identity);
  const source = useBotLookSource(identity, chosen, look);
  const style = useMemo(() => mascotStyle(size, small), [size, small]);
  if (source.kind === "sheet" || source.kind === "catalog") {
    const { pet } = source;
    return (
      <AnimatedPet
        spritesheetUrl={pet.spritesheetUrl}
        state={petState}
        size={style.width}
        still={still}
      />
    );
  }
  return (
    <GradientBall
      colors={source.colors}
      size={style.width}
      seed={source.seed}
      state={petState}
      still={still}
      voiceLevel={voiceLevel}
    />
  );
}
