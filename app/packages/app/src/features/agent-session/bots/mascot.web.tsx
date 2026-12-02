import { Asset } from "expo-asset";
import { mascotAssetForIdentity } from "./mascot-characters";
import { useMascotChoice } from "./mascot-choice";
import { useMascotState } from "./mascot-status";
import {
  AnimatedPet,
  OrbMascot,
  useBotLookSource,
  type DrawableBotLookId,
} from "@/features/agent-session/bots/pets";

const mascotStyle = { objectFit: "contain" as const };
export function DotMascot({
  identity,
  small = false,
  size,
  choice,
  look,
}: {
  identity: string;
  small?: boolean;
  size?: number;
  /** An explicit character id; otherwise the bot's saved choice, then the automatic pick. */
  choice?: string;
  /** Draw with this look instead of the global one (the picker previews pets, never orbs). */
  look?: DrawableBotLookId;
}) {
  const saved = useMascotChoice(identity);
  const chosen = choice ?? saved;
  const petState = useMascotState(identity);
  const source = useBotLookSource(identity, chosen, look);
  const dimension = size ?? (small ? 28 : 68);
  if (source.kind === "sheet" || source.kind === "catalog") {
    const { pet } = source;
    return <AnimatedPet spritesheetUrl={pet.spritesheetUrl} state={petState} size={dimension} />;
  }
  if (source.kind === "orb") {
    return <OrbMascot paletteIndex={source.paletteIndex} size={dimension} state={petState} />;
  }
  // A pet that is not on the offered list shows the automatic character, never a blank.
  const asset = mascotAssetForIdentity(
    identity,
    source.kind === "character" ? source.choice : undefined,
  ) as number | string;
  const uri = typeof asset === "string" ? asset : Asset.fromModule(asset).uri;
  return (
    <img
      src={uri}
      alt=""
      width={dimension}
      height={dimension}
      draggable={false}
      style={mascotStyle}
    />
  );
}
