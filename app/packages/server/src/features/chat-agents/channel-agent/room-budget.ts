/**
 * Per-room reply budget for every chat platform.
 *
 * A chat turn can run a project command, so a human-driven burst or a bot pair can spend real work
 * quickly. This counts replies the host actually sends to one room in a sliding window and holds the
 * room for a cooldown once the budget is spent. It only adds refusals, never widens anything.
 *
 * The chat gateway that preceded this module used 8 replies / 60 s. That is too low for a busy
 * existing group, so the shared budget is 20 / 60 s with a 5 minute cooldown: still far below a
 * runaway loop and above ordinary conversation. Time is injected so tests are deterministic.
 */
export interface RoomReplyBudgetSettings {
  maxReplies: number;
  windowMs: number;
  cooldownMs: number;
}
export const DEFAULT_ROOM_REPLY_BUDGET: RoomReplyBudgetSettings = {
  maxReplies: 20,
  windowMs: 60_000,
  cooldownMs: 300_000,
};

export function createRoomReplyBudget(options?: {
  settings?: Partial<RoomReplyBudgetSettings>;
  now?: () => number;
}) {
  const settings = { ...DEFAULT_ROOM_REPLY_BUDGET, ...options?.settings };
  const now = options?.now ?? Date.now;
  const replies = new Map<string, number[]>();
  const cooldownUntil = new Map<string, number>();
  let lastSweep = 0;

  function sweep(at: number) {
    if (at - lastSweep < settings.windowMs) return;
    lastSweep = at;
    for (const [key, list] of replies)
      if (list.length === 0 || list[list.length - 1]! <= at - settings.windowMs)
        replies.delete(key);
    for (const [key, until] of cooldownUntil) if (until <= at) cooldownUntil.delete(key);
  }

  return {
    /** Checked before a turn starts. A refusal starts no work and sends nothing. */
    admits(roomId: string): boolean {
      const at = now();
      sweep(at);
      if ((cooldownUntil.get(roomId) ?? 0) > at) return false;
      const recent = (replies.get(roomId) ?? []).filter((entry) => entry > at - settings.windowMs);
      return recent.length < settings.maxReplies;
    },
    /** One reply delivered to the room. Spends the budget and starts the cooldown when full. */
    record(roomId: string) {
      const at = now();
      sweep(at);
      const recent = (replies.get(roomId) ?? []).filter((entry) => entry > at - settings.windowMs);
      recent.push(at);
      if (recent.length >= settings.maxReplies) {
        cooldownUntil.set(roomId, at + settings.cooldownMs);
        replies.delete(roomId);
        return;
      }
      replies.set(roomId, recent);
    },
  };
}
export type RoomReplyBudget = ReturnType<typeof createRoomReplyBudget>;
