import { z } from "zod";
import { SongCreationIntentSchema } from "@getpaseo/protocol/song-creation";
import type { BotsDraftPolicyStorage } from "./repository";

export const BotsSendReviewSchema = z.strictObject({
  version: z.literal(1),
  draftId: z.string().min(1).max(120),
  serverId: z.string().min(1).max(200),
  snapshot: z.string().max(65536),
  provider: z.string().nullable(),
  intent: SongCreationIntentSchema,
  approved: z.string().nullable(),
  locked: z.boolean(),
});
export type BotsSendReview = z.infer<typeof BotsSendReviewSchema>;
const queues = new WeakMap<BotsDraftPolicyStorage, Map<string, Promise<unknown>>>();
const keyFor = (draftId: string, serverId: string) => {
  if (!draftId.trim() || draftId.length > 120 || !serverId.trim() || serverId.length > 200)
    throw new Error("SONG_CREATION_REVIEW_INVALID");
  return `amble-song-send-review-v1:${encodeURIComponent(draftId)}:${encodeURIComponent(serverId)}`;
};
const parse = (raw: string, draftId: string, serverId: string) => {
  if (new TextEncoder().encode(raw).length > 131072)
    throw new Error("SONG_CREATION_REVIEW_INVALID");
  const value = BotsSendReviewSchema.parse(JSON.parse(raw));
  if (value.draftId !== draftId || value.intent.draftId !== draftId || value.serverId !== serverId)
    throw new Error("SONG_CREATION_REVIEW_INVALID");
  return value;
};
const identity = (record: BotsSendReview) =>
  JSON.stringify([
    record.draftId,
    record.serverId,
    record.snapshot,
    record.provider,
    record.intent,
  ]);
export function createBotsSendReviews(storage: BotsDraftPolicyStorage) {
  const load = async (draftId: string, serverId: string) => {
    const raw = await storage.getItem(keyFor(draftId, serverId));
    return raw === null ? null : parse(raw, draftId, serverId);
  };
  /** One writer at a time for each draft and computer. */
  const inTurn = <T>(key: string, action: () => Promise<T>): Promise<T> => {
    let queue = queues.get(storage);
    if (!queue) {
      queue = new Map();
      queues.set(storage, queue);
    }
    const pending = (queue.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(() =>
        typeof navigator !== "undefined" && navigator.locks
          ? navigator.locks.request(key, action)
          : action(),
      );
    queue.set(key, pending);
    void pending
      .finally(() => {
        if (queue.get(key) === pending) queue.delete(key);
      })
      .catch(() => undefined);
    return pending as Promise<T>;
  };
  return {
    load,
    /** Removes the saved choices of a send that never locked; false when one did. */
    discardUnsent(draftId: string, serverId: string) {
      const key = keyFor(draftId, serverId);
      return inTurn(key, async () => {
        if ((await load(draftId, serverId))?.locked) return false;
        await storage.removeItem(key);
        return true;
      });
    },
    save(input: BotsSendReview) {
      const value = BotsSendReviewSchema.parse(input);
      const key = keyFor(value.draftId, value.serverId);
      const raw = JSON.stringify(value);
      parse(raw, value.draftId, value.serverId);
      return inTurn(key, async () => {
        const previous = await load(value.draftId, value.serverId);
        if (previous?.locked && identity(previous) !== identity(value))
          throw new Error("SONG_CREATION_REVIEW_LOCKED");
        // An old form callback cannot unlock settings that already checkpointed a creation attempt.
        const saved = previous?.locked ? { ...previous, approved: previous.approved } : value;
        await storage.setItem(key, JSON.stringify(saved));
        return saved;
      });
    },
  };
}
