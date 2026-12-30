import type { BotNotifyLevel, BotNotifyLevels } from "@getpaseo/protocol/bot-runtime";
import { create } from "zustand";
import { requestBotNotifyLevels, supportsBotNotifications } from "../host-capabilities";

interface BotNotifyState {
  /** The levels each computer last reported. */
  levels: Record<string, BotNotifyLevels["levels"]>;
  pending: Record<string, boolean>;
  failed: Record<string, boolean>;
  load(serverId: string): Promise<void>;
  /** Sets the level on every named computer; `failed` when one was not reached. */
  setLevel(dotId: string, serverIds: readonly string[], level: BotNotifyLevel): Promise<void>;
}

export const useBotNotifyStore = create<BotNotifyState>((set, get) => ({
  levels: {},
  pending: {},
  failed: {},
  async load(serverId) {
    if (!supportsBotNotifications(serverId)) return;
    try {
      const result = await requestBotNotifyLevels(serverId, { action: "notify_list" });
      set((state) => ({ levels: { ...state.levels, [serverId]: result.levels } }));
    } catch {
      // Keep what was last known; the row reports its own failures.
    }
  },
  async setLevel(dotId, serverIds, level) {
    if (get().pending[dotId]) return;
    set((state) => ({
      pending: { ...state.pending, [dotId]: true },
      failed: { ...state.failed, [dotId]: false },
    }));
    const reached = await Promise.all(
      serverIds.map(async (serverId) => {
        try {
          const result = await requestBotNotifyLevels(serverId, {
            action: "set_bot_notify_level",
            dotId,
            level,
          });
          set((state) => ({ levels: { ...state.levels, [serverId]: result.levels } }));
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
