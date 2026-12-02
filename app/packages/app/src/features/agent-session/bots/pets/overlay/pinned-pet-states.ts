import { create } from "zustand";
import type { PetState } from "../pet-sheet";

interface PinnedPetStates {
  /** Each pinned bot's pose, as last reported by a Bots view. Missing means idle. */
  states: Readonly<Record<string, PetState>>;
  report(botId: string, state: PetState): void;
  forget(botId: string): void;
}

/**
 * Where a desktop pet's pose comes from. The window is kept by the app (see PinnedPetWindows), so it
 * is there from the start, whichever page is open. A Bots view that knows a bot's agent status
 * reports it here; until one does, the pet idles.
 */
export const usePinnedPetStates = create<PinnedPetStates>()((set) => ({
  states: {},
  report: (botId, state) =>
    set((current) =>
      current.states[botId] === state ? current : { states: { ...current.states, [botId]: state } },
    ),
  forget: (botId) =>
    set((current) => {
      if (!(botId in current.states)) return current;
      const { [botId]: _removed, ...rest } = current.states;
      return { states: rest };
    }),
}));
