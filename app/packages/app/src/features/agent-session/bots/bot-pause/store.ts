import { create } from "zustand";
import type { BotPauses } from "@getpaseo/protocol/bot-runtime";
import { requestBotPauses, supportsBotPause } from "../host-capabilities";

interface BotPauseState {
  /** The paused Bot ids each computer last reported. */
  paused: Record<string, readonly string[]>;
  /** End times of timed pauses, by computer. A computer that takes none has no entry. */
  until: Record<string, Readonly<Record<string, number>>>;
  pending: Record<string, boolean>;
  failed: Record<string, boolean>;
  load(serverId: string): Promise<void>;
  /**
   * Pauses or resumes the Bot on every named computer; `failed` when one was not reached. With
   * `until` the pause ends by itself.
   */
  setPaused(
    dotId: string,
    serverIds: readonly string[],
    paused: boolean,
    until?: number,
  ): Promise<void>;
}

function reported(
  state: Pick<BotPauseState, "paused" | "until">,
  serverId: string,
  result: BotPauses,
) {
  return {
    paused: { ...state.paused, [serverId]: result.paused },
    ...(result.until ? { until: { ...state.until, [serverId]: result.until } } : {}),
  };
}

/** Shared by the settings switch and the chat banner, so both say the same. */
export const useBotPauseStore = create<BotPauseState>((set, get) => ({
  paused: {},
  until: {},
  pending: {},
  failed: {},
  async load(serverId) {
    if (!supportsBotPause(serverId)) return;
    try {
      const result = await requestBotPauses(serverId, { action: "pause_list" });
      set((state) => reported(state, serverId, result));
    } catch {
      // Keep what was last known; the switch reports its own failures.
    }
  },
  async setPaused(dotId, serverIds, paused, until) {
    if (get().pending[dotId]) return;
    set((state) => ({
      pending: { ...state.pending, [dotId]: true },
      failed: { ...state.failed, [dotId]: false },
    }));
    const reached = await Promise.all(
      serverIds.map(async (serverId) => {
        try {
          const result = await requestBotPauses(serverId, {
            action: "set_bot_paused",
            dotId,
            paused,
            ...(until === undefined ? {} : { until }),
          });
          set((state) => reported(state, serverId, result));
          return true;
        } catch {
          return false;
        }
      }),
    );
    set((state) => ({
      pending: { ...state.pending, [dotId]: false },
      failed: { ...state.failed, [dotId]: reached.includes(false) },
    }));
  },
}));
