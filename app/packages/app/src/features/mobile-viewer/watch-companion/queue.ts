/**
 * One queued send per chat, used only when a reviewed Send reached a busy chat. It is visible,
 * cancellable and expires; the caller rechecks authority and consent at send time. The message
 * id is carried through so a retry never sends twice.
 */
export const WATCH_QUEUE_TTL_MS = 10 * 60_000;
export const WATCH_QUEUE_MAX_ENTRIES = 8;

export interface WatchQueuedSend {
  id: string;
  targetKey: string;
  identity: string;
  text: string;
  messageId: string;
  createdAt: number;
  expiresAt: number;
}

export interface WatchSendQueue {
  enqueue(input: {
    targetKey: string;
    identity: string;
    text: string;
    messageId: string;
  }): WatchQueuedSend | null;
  forTarget(targetKey: string): WatchQueuedSend | null;
  /** Live entries, after removing expired ones. */
  ready(): WatchQueuedSend[];
  /** Expired entries removed since the last call. */
  takeExpired(): WatchQueuedSend[];
  cancel(id: string): WatchQueuedSend | null;
  remove(id: string): void;
  clear(): void;
  size(): number;
}

export function createWatchSendQueue(
  now: () => number,
  uuid: () => string,
  ttlMs = WATCH_QUEUE_TTL_MS,
): WatchSendQueue {
  const entries = new Map<string, WatchQueuedSend>();
  const expired: WatchQueuedSend[] = [];

  function prune() {
    const at = now();
    for (const [key, entry] of entries)
      if (entry.expiresAt <= at) {
        entries.delete(key);
        expired.push(entry);
        if (expired.length > WATCH_QUEUE_MAX_ENTRIES) expired.shift();
      }
  }

  function forTarget(targetKey: string): WatchQueuedSend | null {
    prune();
    return entries.get(targetKey) ?? null;
  }

  return {
    enqueue(input) {
      prune();
      if (entries.has(input.targetKey)) return null;
      if (entries.size >= WATCH_QUEUE_MAX_ENTRIES) return null;
      const entry: WatchQueuedSend = {
        id: uuid(),
        targetKey: input.targetKey,
        identity: input.identity,
        text: input.text,
        messageId: input.messageId,
        createdAt: now(),
        expiresAt: now() + ttlMs,
      };
      entries.set(entry.targetKey, entry);
      return entry;
    },
    forTarget,
    ready() {
      prune();
      return [...entries.values()];
    },
    takeExpired() {
      prune();
      return expired.splice(0);
    },
    cancel(id) {
      for (const [key, entry] of entries) {
        if (entry.id !== id) continue;
        entries.delete(key);
        return entry;
      }
      return null;
    },
    remove(id) {
      for (const [key, entry] of entries) {
        if (entry.id === id) {
          entries.delete(key);
          return;
        }
      }
    },
    clear() {
      entries.clear();
    },
    size() {
      prune();
      return entries.size;
    },
  };
}
