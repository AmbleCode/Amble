import { create } from "zustand";

/** The pinned pet's picture could not be read here, so its desktop window cannot draw it. */
export const PET_OVERLAY_SHEET_UNREADABLE = "PET_OVERLAY_SHEET_UNREADABLE";

export type PetDesktopProblem = typeof PET_OVERLAY_SHEET_UNREADABLE;

interface PetDesktopProblems {
  /** Bots whose pet is pinned to the desktop but cannot be shown there, with the reason. */
  problems: Readonly<Record<string, PetDesktopProblem>>;
  report(botId: string, problem: PetDesktopProblem): void;
  clear(botId: string): void;
}

/**
 * Why a pinned pet is not on the desktop. While a bot has a problem here its pet stays beside the
 * chat, and its settings say why, so a pinned pet never silently disappears. The pin itself is
 * kept: turning it off clears the problem, and turning it on again tries once more.
 */
export const usePetDesktopProblems = create<PetDesktopProblems>()((set) => ({
  problems: {},
  report: (botId, problem) =>
    set((current) =>
      current.problems[botId] === problem
        ? current
        : { problems: { ...current.problems, [botId]: problem } },
    ),
  clear: (botId) =>
    set((current) => {
      if (!(botId in current.problems)) return current;
      const { [botId]: _removed, ...rest } = current.problems;
      return { problems: rest };
    }),
}));
