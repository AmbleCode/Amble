import {
  DRAFT_PROFILE_INTENT_MAX_BYTES,
  DraftProfileIntentSchema,
  type DraftProfileIntent,
} from "./model";

export interface DraftProfileStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}
const keyFor = (draftId: string) => {
  if (!draftId.trim() || draftId.length > 120) throw new Error("AGENT_PROFILE_DRAFT_INVALID");
  return `amble-agent-profile-draft-v1:${encodeURIComponent(draftId)}`;
};
const queues = new WeakMap<DraftProfileStorage, Map<string, Promise<unknown>>>();
function serialize<T>(
  storage: DraftProfileStorage,
  key: string,
  operation: () => Promise<T>,
): Promise<T> {
  let pending = queues.get(storage);
  if (!pending) {
    pending = new Map();
    queues.set(storage, pending);
  }
  const tail = pending.get(key) ?? Promise.resolve();
  const result = tail
    .catch(() => undefined)
    .then(async () => {
      if (typeof navigator !== "undefined" && navigator.locks)
        return navigator.locks.request(key, operation);
      return operation();
    });
  pending.set(key, result);
  void result
    .finally(() => {
      if (pending!.get(key) === result) pending!.delete(key);
    })
    .catch(() => undefined);
  return result;
}

/** Each draft has its own immutable snapshot; concurrent different drafts cannot overwrite it. */
export function createDraftProfileIntentRepository(storage: DraftProfileStorage) {
  return {
    async save(value: DraftProfileIntent): Promise<void> {
      const intent = DraftProfileIntentSchema.parse(value);
      const serialized = JSON.stringify(intent);
      if (new TextEncoder().encode(serialized).length > DRAFT_PROFILE_INTENT_MAX_BYTES)
        throw new Error("AGENT_PROFILE_DRAFT_LIMIT");
      const key = keyFor(intent.draftId);
      await serialize(storage, key, async () => {
        const existing = await storage.getItem(key);
        if (existing !== null && existing !== serialized)
          throw new Error("AGENT_PROFILE_DRAFT_CONFLICT");
        if (existing === null) await storage.setItem(key, serialized);
      });
    },
    async load(draftId: string): Promise<DraftProfileIntent | null> {
      const serialized = await storage.getItem(keyFor(draftId));
      if (serialized === null) return null;
      if (new TextEncoder().encode(serialized).length > DRAFT_PROFILE_INTENT_MAX_BYTES)
        throw new Error("AGENT_PROFILE_DRAFT_LIMIT");
      const parsed = DraftProfileIntentSchema.safeParse(JSON.parse(serialized));
      if (!parsed.success || parsed.data.draftId !== draftId)
        throw new Error("AGENT_PROFILE_DRAFT_INVALID");
      return parsed.data;
    },
    clear(draftId: string): Promise<void> {
      const key = keyFor(draftId);
      return serialize(storage, key, () => storage.removeItem(key));
    },
  };
}
