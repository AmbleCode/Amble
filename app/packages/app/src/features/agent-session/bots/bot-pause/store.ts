import { create } from "zustand";
import { requestBotPauses, supportsBotPause } from "../host-capabilities";

interface BotPauseState {
  /** The paused Bot ids each computer last reported. */
  paused: Record<string, readonly string[]>;
  pending: Record<string, boolean>;
  failed: Record<string, boolean>;
  load(serverId: string): Promise<void>;
  /** Pauses or resumes the Bot on every named computer; `failed` when one was not reached. */
  setPaused(dotId: string, serverIds: readonly string[], paused: boolean): Promise<void>;
}

/** Shared by the settings switch and the chat banner, so both say the same. */
export const useBotPauseStore = create<BotPauseState>((set, get) => ({
  paused: {},
  pending: {},
  failed: {},
  async load(serverId) {
    if (!supportsBotPause(serverId)) return;
    try {
      const result = await requestBotPauses(serverId, { action: "pause_list" });
      set((state) => ({ paused: { ...state.paused, [serverId]: result.paused } }));
    } catch {
      // Keep what was last known; the switch reports its own failures.
    }
  },
  async setPaused(dotId, serverIds, paused) {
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
          });
          set((state) => ({ paused: { ...state.paused, [serverId]: result.paused } }));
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
