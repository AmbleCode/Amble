import { BotRunScheduleSettingsSchema, type BotRunScheduleSettings } from "@getpaseo/protocol/bots";
import type { BotRunSchedule } from "@getpaseo/protocol/bot-creation";

interface RunScheduleStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const keyFor = (dotId: string) => `amble-bot-run-schedule-v1:${encodeURIComponent(dotId)}`;

/**
 * This device's copy of each Bot's run schedule. The computer keeps the shared one beside its Bots
 * document (`sync.ts`); the newer of the two wins, so a choice made while a computer was away is
 * delivered later instead of being lost.
 */
export function createBotRunSchedules(storage: RunScheduleStorage) {
  // A Bot's first chat can open while its choice is still being written.
  const writing = new Map<string, Promise<unknown>>();
  const listeners = new Set<() => void>();
  const read = async (dotId: string): Promise<BotRunScheduleSettings | null> => {
    const saved = await storage.getItem(keyFor(dotId));
    return saved === null ? null : BotRunScheduleSettingsSchema.parse(JSON.parse(saved));
  };
  const queue = <T>(dotId: string, action: () => Promise<T>): Promise<T> => {
    const next = (writing.get(dotId) ?? Promise.resolve()).then(action);
    writing.set(
      dotId,
      next.catch(() => undefined),
    );
    return next;
  };
  const write = (dotId: string, saved: BotRunScheduleSettings) =>
    storage.setItem(keyFor(dotId), JSON.stringify(BotRunScheduleSettingsSchema.parse(saved)));
  return {
    /** Null when nothing was chosen. A saved value that cannot be read is an error, never a default. */
    async load(dotId: string): Promise<BotRunScheduleSettings | null> {
      await writing.get(dotId);
      return read(dotId);
    },
    /** Keeps the computer's copy here. */
    save(dotId: string, saved: BotRunScheduleSettings): Promise<void> {
      return queue(dotId, () => write(dotId, saved));
    },
    /** The person's choice on this device, dated after any copy it replaces. */
    choose(
      dotId: string,
      runSchedule: BotRunSchedule,
      now = Date.now(),
    ): Promise<BotRunScheduleSettings> {
      return queue(dotId, async () => {
        const before = await read(dotId).catch(() => null);
        const saved = { runSchedule, updatedAt: Math.max(now, (before?.updatedAt ?? -1) + 1) };
        await write(dotId, saved);
        for (const listener of listeners) listener();
        return saved;
      });
    },
    /** Told after each choice made on this device. */
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
export type BotRunSchedules = ReturnType<typeof createBotRunSchedules>;
