import { useEffect } from "react";
import { useRetainedPanelActive } from "@/components/retained-panel";
import type { PetState } from "./pet-sheet";
import { FloatingBotPet } from "./floating-pet";
import { canPopOutPet } from "./overlay/bridge";
import { usePetHostClaim } from "./pet-host-claim";
import { usePetPrefsStore } from "./pet-prefs-store";
import { usePet } from "./use-pet";
import { usePetOverlaySync } from "./overlay/use-pet-overlay-sync";
import { usePinnedPetStates } from "./overlay/pinned-pet-states";
import { usePetDesktopProblems } from "./overlay/pet-desktop-problems";

/**
 * Floats the bot's pet over the workspace when the person turned that on. It shows only for an
 * offered pet, and its animation is `state`, the bot's own agent status. Only one view draws the
 * pet at a time, so panes side by side, or a hidden view kept mounted, never show it twice. A bot
 * pinned to the desktop has its pet in its own window instead (see PinnedPetWindows), so this
 * in-window pet steps aside for it.
 */
export function FloatingPetHost({
  dot,
  state,
}: {
  dot: { id: string; mascot?: string } | undefined;
  state: PetState;
}) {
  const floating = usePetPrefsStore((s) => s.floating);
  const pinned = usePetPrefsStore((s) => (dot ? dot.id in s.pinned : false));
  // A pinned pet that cannot be shown on the desktop stays here instead of vanishing.
  const stuck = usePetDesktopProblems((s) => (dot ? dot.id in s.problems : false));
  const chosen = usePet(dot?.mascot);
  const active = useRetainedPanelActive();
  const wanted = floating && !(pinned && canPopOutPet() && !stuck) ? chosen : null;
  const owns = usePetHostClaim(active && wanted !== null);
  const pet = owns ? wanted : null;
  if (!pet) return null;
  return <FloatingBotPet pet={pet} state={state} />;
}

/**
 * One pinned bot's pet in its own desktop window. It renders nothing itself; it keeps the window
 * open for as long as it is mounted. PinnedPetWindows mounts it once per app window, so the window
 * does not depend on which page is open. Its pose comes from usePinnedPetStates.
 */
export function PinnedPetWindow({ botId, mascot }: { botId: string; mascot: string | undefined }) {
  const pet = usePet(mascot);
  const state = usePinnedPetStates((s) => s.states[botId] ?? "idle");
  usePetOverlaySync(botId, pet, state);
  return null;
}

/** Tells a pinned bot's desktop pet what that bot is doing, while this view knows. */
export function useReportPinnedPetState(botId: string, state: PetState): void {
  useEffect(() => {
    usePinnedPetStates.getState().report(botId, state);
  }, [botId, state]);
  useEffect(() => () => usePinnedPetStates.getState().forget(botId), [botId]);
}
