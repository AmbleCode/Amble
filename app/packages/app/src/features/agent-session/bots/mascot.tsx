import { useMemo } from "react";
import { Image } from "react-native";
import { mascotAssetForIdentity } from "./mascot-characters";
import { useMascotChoice } from "./mascot-choice";
import { useMascotState } from "./mascot-status";
import {
  AnimatedPet,
  OrbMascot,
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
}: {
  identity: string;
  small?: boolean;
  size?: number;
  /** An explicit character id; otherwise the bot's saved choice, then the automatic pick. */
  choice?: string;
  /** Draw with this look instead of the global one (the picker previews pets, never orbs). */
  look?: DrawableBotLookId;
  /** Hold the pet's idle frame: for small icons in long lists. Orbs and dots are already still. */
  still?: boolean;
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
  if (source.kind === "orb") {
    return <OrbMascot paletteIndex={source.paletteIndex} size={style.width} state={petState} />;
  }
  return (
    <Image
      source={mascotAssetForIdentity(
        identity,
        source.kind === "character" ? source.choice : undefined,
      )}
      resizeMode="contain"
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
