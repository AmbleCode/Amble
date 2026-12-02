import {
  FloatingPetHost,
  useReportPinnedPetState,
  usePetPrefsStore,
} from "@/features/agent-session/bots/pets";
import { useMascotState } from "./mascot-status";
import type { Dot } from "./model";

/** Floats the selected bot's pet, animated by what that bot's agent is doing. */
export function BotPetHost({
  dots,
  selectedDotId,
}: {
  dots: readonly Pick<Dot, "id" | "mascot">[];
  selectedDotId: string | null;
}) {
  const dot = selectedDotId ? dots.find((entry) => entry.id === selectedDotId) : undefined;
  const state = useMascotState(dot?.id ?? "");
  const pinned = usePetPrefsStore((s) => s.pinned);
  return (
    <>
      <FloatingPetHost dot={dot} state={state} />
      {dots
        .filter((entry) => entry.id in pinned)
        .map((entry) => (
          <PinnedBotPet key={entry.id} dot={entry} />
        ))}
    </>
  );
}

/**
 * Animates a pinned bot's desktop pet with that bot's own agent status. The window itself is kept
 * by PinnedPetWindows at the app level, so it is there before Bots is opened and stays when it closes.
 */
function PinnedBotPet({ dot }: { dot: Pick<Dot, "id" | "mascot"> }) {
  useReportPinnedPetState(dot.id, useMascotState(dot.id));
  return null;
}
