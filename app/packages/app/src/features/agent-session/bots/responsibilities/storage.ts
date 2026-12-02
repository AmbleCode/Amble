export interface ResponsibilityStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
}

export interface ResponsibilityDraftStore {
  read(scope: string): Promise<string | null>;
  write(scope: string, expected: string | null, next: string): Promise<void>;
}

const MAX_DRAFT_CHARACTERS = 256_000;
// Remounted panels share the same injected device backend. Keep their write
// lanes together even on platforms without browser-wide navigator.locks.
const storageWrites = new WeakMap<ResponsibilityStorage, Map<string, Promise<void>>>();
const keyFor = (scope: string) => {
  if (!scope || scope.length > 8192) throw new Error("SONG_RESPONSIBILITY_DRAFT_INVALID");
  return `amble-song-responsibility-draft-v1:${encodeURIComponent(scope)}`;
};

/** Inject the existing device store. Importing this module performs no reads or writes. */
export function createResponsibilityDraftStore(
  storage: ResponsibilityStorage,
  lock: (key: string, run: () => Promise<void>) => Promise<void> = async (key, run) => {
    if (typeof navigator !== "undefined" && navigator.locks)
      await navigator.locks.request(key, run);
    else await run();
  },
): ResponsibilityDraftStore {
  const writes = storageWrites.get(storage) ?? new Map<string, Promise<void>>();
  storageWrites.set(storage, writes);
  return {
    async read(scope) {
      const key = keyFor(scope);
      await writes.get(key)?.catch(() => undefined);
      const raw = await storage.getItem(key);
      if (raw && raw.length > MAX_DRAFT_CHARACTERS)
        throw new Error("SONG_RESPONSIBILITY_DRAFT_INVALID");
      return raw;
    },
    write(scope, expected, next) {
      const key = keyFor(scope);
      if (next.length > MAX_DRAFT_CHARACTERS)
        return Promise.reject(new Error("SONG_RESPONSIBILITY_DRAFT_LIMIT"));
      const work = (writes.get(key) ?? Promise.resolve())
        .catch(() => undefined)
        .then(() =>
          lock(key, async () => {
            if ((await storage.getItem(key)) !== expected)
              throw new Error("SONG_RESPONSIBILITY_DRAFT_CONFLICT");
            await storage.setItem(key, next);
          }),
        );
      writes.set(key, work);
      void work
        .finally(() => {
          if (writes.get(key) === work) writes.delete(key);
        })
        .catch(() => undefined);
      return work;
    },
  };
}
