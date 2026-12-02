// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { PersistStorage } from "zustand/middleware";

export const DRAFT_PERSIST_INTERVAL_MS = 200;
export interface PersistenceScheduler {
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => unknown;
  cancel: (handle: unknown) => void;
}

export interface DraftPersistStorage<T> extends PersistStorage<T> {
  flush: () => Promise<void>;
  flushForHandoff: () => Promise<void>;
}

let nextSystemTimerId = 0;
const systemTimers = new Map<number, ReturnType<typeof setTimeout>>();
const systemScheduler: PersistenceScheduler = {
  now: Date.now,
  schedule: (callback, delayMs) => {
    const id = nextSystemTimerId++;
    systemTimers.set(
      id,
      setTimeout(() => {
        systemTimers.delete(id);
        callback();
      }, delayMs),
    );
    return id;
  },
  cancel: (handle) => {
    if (typeof handle !== "number") return;
    const timer = systemTimers.get(handle);
    if (timer === undefined) return;
    clearTimeout(timer);
    systemTimers.delete(handle);
  },
};

export function createDraftPersistStorage<T>(
  storage: PersistStorage<T>,
  scheduler?: PersistenceScheduler,
): DraftPersistStorage<T>;
export function createDraftPersistStorage<T>(
  storage: PersistStorage<T> | undefined,
  scheduler?: PersistenceScheduler,
): DraftPersistStorage<T> | undefined;
export function createDraftPersistStorage<T>(
  storage: PersistStorage<T> | undefined,
  scheduler: PersistenceScheduler = systemScheduler,
): DraftPersistStorage<T> | undefined {
  if (!storage) {
    return undefined;
  }

  interface Checkpoint {
    name: string;
    value: Parameters<typeof storage.setItem>[1];
  }
  let pending: Checkpoint | null = null;
  let timer: unknown = null;
  let lastWriteAt = -Infinity;
  let lastWriteFailed = false;
  let failed: Checkpoint | null = null;
  let transaction: Promise<void> | null = null;

  // Keep synchronous adapters synchronous; asynchronous adapters share one FIFO owner.
  const serialize = (operation: () => void | Promise<void>): void | Promise<void> => {
    const result = transaction ? transaction.then(operation) : operation();
    if (result && typeof (result as PromiseLike<void>).then === "function") {
      const completion = Promise.resolve(result);
      const drained = completion.then(
        () => undefined,
        () => undefined,
      );
      transaction = drained;
      void drained.then(() => {
        if (transaction === drained) transaction = null;
        return undefined;
      });
      return completion;
    }
  };
  const cancelTimer = () => {
    if (timer !== null) {
      scheduler.cancel(timer);
      timer = null;
    }
  };
  const flush = async (): Promise<void> => {
    cancelTimer();
    const write = pending;
    pending = null;
    if (!write) {
      await transaction;
      return;
    }
    lastWriteAt = scheduler.now();
    await serialize(() => {
      const succeeded = () => {
        lastWriteFailed = false;
        failed = null;
      };
      const rejected = (error: unknown) => {
        lastWriteFailed = true;
        failed = write;
        console.warn("[DraftStore] Failed to persist draft checkpoint", error);
      };
      try {
        const result = storage.setItem(write.name, write.value);
        if (result && typeof (result as PromiseLike<void>).then === "function") {
          return Promise.resolve(result).then(succeeded, rejected);
        }
        succeeded();
      } catch (error) {
        rejected(error);
      }
    });
  };
  const drain = async () => {
    while (true) {
      await flush();
      if (!pending && !transaction) break;
    }
  };

  return {
    getItem: (name) => storage.getItem(name),
    flushForHandoff: async () => {
      await drain();
      // Retry the retained latest failed snapshot, never an older acknowledged write.
      if (failed) {
        pending ??= failed;
        await drain();
      }
      if (lastWriteFailed) throw new Error("DRAFT_PERSIST_FAILED");
    },
    setItem: (name, value) => {
      pending = { name, value };
      const delay = DRAFT_PERSIST_INTERVAL_MS - (scheduler.now() - lastWriteAt);
      if (delay <= 0) {
        return flush();
      }
      timer ??= scheduler.schedule(() => {
        void flush();
      }, delay);
    },
    removeItem: (name) => {
      cancelTimer();
      pending = null;
      lastWriteAt = scheduler.now();
      return serialize(() => {
        const cleared = () => {
          failed = null;
          lastWriteFailed = false;
        };
        const result = storage.removeItem(name);
        if (result && typeof (result as PromiseLike<void>).then === "function") {
          return Promise.resolve(result).then(cleared);
        }
        cleared();
      });
    },
    flush,
  };
}
