import type { SharedValue } from "react-native-reanimated";
import { useMascotChoice } from "./mascot-choice";
import { useMascotState } from "./mascot-status";
import {
  AnimatedPet,
  GradientBall,
  useBotLookSource,
  type DrawableBotLookId,
} from "@/features/agent-session/bots/pets";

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
  const dimension = size ?? (small ? 28 : 68);
  if (source.kind === "sheet" || source.kind === "catalog") {
    const { pet } = source;
    return (
      <AnimatedPet
        spritesheetUrl={pet.spritesheetUrl}
        state={petState}
        size={dimension}
        still={still}
      />
    );
  }
  return (
    <GradientBall
      colors={source.colors}
      size={dimension}
      seed={source.seed}
      state={petState}
      still={still}
      voiceLevel={voiceLevel}
    />
  );
}
