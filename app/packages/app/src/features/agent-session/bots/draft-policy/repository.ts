import { BotsDraftPolicySchema, type BotsDraftPolicy } from "./model";

export interface BotsDraftPolicyStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
const keyFor = (id: string) => {
  if (!id.trim() || id.length > 120) throw new Error("SONG_DRAFT_POLICY_INVALID");
  return `amble-song-draft-policy-v1:${encodeURIComponent(id)}`;
};
/** The person's choice to send this Bot draft as an ordinary chat from this device. */
const ordinaryKeyFor = (id: string) => `amble-song-draft-ordinary-v1:${encodeURIComponent(id)}`;
const queues = new WeakMap<BotsDraftPolicyStorage, Map<string, Promise<unknown>>>();
export function mutateBotsDraftStorage<T>(
  storage: BotsDraftPolicyStorage,
  key: string,
  action: () => Promise<T>,
): Promise<T> {
  let queue = queues.get(storage);
  if (!queue) {
    queue = new Map();
    queues.set(storage, queue);
  }
  const operation = (queue.get(key) ?? Promise.resolve())
    .catch(() => undefined)
    .then(() =>
      typeof navigator !== "undefined" && navigator.locks
        ? navigator.locks.request(key, action)
        : action(),
    );
  queue.set(key, operation);
  void operation
    .finally(() => {
      if (queue!.get(key) === operation) queue!.delete(key);
    })
    .catch(() => undefined);
  return operation;
}
const bounded = (serialized: string) => {
  if (new TextEncoder().encode(serialized).length > 65536)
    throw new Error("SONG_DRAFT_POLICY_LIMIT");
};

export function createBotsDraftPolicyRepository(storage: BotsDraftPolicyStorage) {
  return {
    async save(raw: BotsDraftPolicy) {
      const value = BotsDraftPolicySchema.parse(raw);
      const serialized = JSON.stringify(value);
      bounded(serialized);
      const key = keyFor(value.draftId);
      await mutateBotsDraftStorage(storage, key, async () => {
        const before = await storage.getItem(key);
        if (before !== null && before !== serialized) throw new Error("SONG_DRAFT_POLICY_CONFLICT");
        if (before === null) await storage.setItem(key, serialized);
      });
    },
    async load(draftId: string) {
      const serialized = await storage.getItem(keyFor(draftId));
      if (serialized === null) return null;
      bounded(serialized);
      const value = BotsDraftPolicySchema.parse(JSON.parse(serialized));
      if (value.draftId !== draftId) throw new Error("SONG_DRAFT_POLICY_INVALID");
      return value;
    },
    clear(draftId: string) {
      const key = keyFor(draftId);
      return mutateBotsDraftStorage(storage, key, () => storage.removeItem(key));
    },
    /** For an unsent draft whose Bot settings changed; `save` never overwrites. */
    async replace(raw: BotsDraftPolicy) {
      const value = BotsDraftPolicySchema.parse(raw);
      const serialized = JSON.stringify(value);
      bounded(serialized);
      const key = keyFor(value.draftId);
      await mutateBotsDraftStorage(storage, key, () => storage.setItem(key, serialized));
    },
    /** Drops the draft's Bot request and remembers that the person asked for that. */
    chooseOrdinary(draftId: string) {
      const key = keyFor(draftId);
      return mutateBotsDraftStorage(storage, key, async () => {
        await storage.setItem(ordinaryKeyFor(draftId), "1");
        await storage.removeItem(key);
      });
    },
    async choseOrdinary(draftId: string) {
      return (await storage.getItem(ordinaryKeyFor(draftId))) !== null;
    },
  };
}
