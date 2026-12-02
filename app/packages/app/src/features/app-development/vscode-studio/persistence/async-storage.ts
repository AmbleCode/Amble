import { classifyStudioPersistenceKey, studioPersistenceError } from "./policy";
import { createStudioUiStatePort, type StudioUiStateApi } from "./state";

export interface StudioBackingStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getAllKeys?(): Promise<readonly string[]>;
}
type StorageCallback = (error?: Error | null) => void;
type StorageReadCallback = (error?: Error | null, value?: string | null) => void;
const asError = (error: unknown): Error =>
  error instanceof Error ? error : studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_FAILED");

/** Inject as the dedicated VS Code AsyncStorage overlay before owner modules import. */
export function createStudioAsyncStorage(input: {
  api: StudioUiStateApi;
  fallback?: StudioBackingStorage;
}) {
  const port = createStudioUiStatePort(input.api);
  const isPublic = (key: string) => classifyStudioPersistenceKey(key) !== "private-owner";
  const fallback = () => {
    if (!input.fallback)
      throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_PRIVATE_OWNER_REQUIRED");
    return input.fallback;
  };
  const read = async (key: string): Promise<string | null> =>
    isPublic(key) ? (port.read().entries[key] ?? null) : fallback().getItem(key);
  const write = async (pairs: readonly [string, string][]): Promise<void> => {
    const ui = pairs.filter(([key]) => isPublic(key));
    const privatePairs = pairs.filter(([key]) => !isPublic(key));
    if (privatePairs.length) fallback();
    if (ui.length)
      port.mutate((entries) => {
        for (const [key, value] of ui) entries[key] = value;
      });
    for (const [key, value] of privatePairs) await fallback().setItem(key, value);
  };
  const remove = async (keys: readonly string[]) => {
    const ui = keys.filter(isPublic);
    const privateKeys = keys.filter((key) => !isPublic(key));
    if (privateKeys.length) fallback();
    if (ui.length)
      port.mutate((entries) => {
        for (const key of ui) delete entries[key];
      });
    for (const key of privateKeys) await fallback().removeItem(key);
  };
  const notify = async <T>(
    operation: Promise<T>,
    callback?: (error?: Error | null, value?: T) => void,
  ): Promise<T> => {
    try {
      const result = await operation;
      callback?.(null, result);
      return result;
    } catch (error) {
      callback?.(asError(error));
      throw error;
    }
  };
  const storage = {
    getItem(key: string, callback?: StorageReadCallback) {
      return notify(read(key), callback);
    },
    setItem(key: string, value: string, callback?: StorageCallback) {
      return notify(write([[key, value]]), callback);
    },
    removeItem(key: string, callback?: StorageCallback) {
      return notify(remove([key]), callback);
    },
    multiGet(
      keys: readonly string[],
      callback?: (error?: Error | null, pairs?: [string, string | null][]) => void,
    ) {
      return notify(
        Promise.all(
          keys.map(async (key): Promise<[string, string | null]> => [key, await read(key)]),
        ),
        callback,
      );
    },
    multiSet(pairs: readonly [string, string][], callback?: StorageCallback) {
      return notify(write(pairs), callback);
    },
    multiRemove(keys: readonly string[], callback?: StorageCallback) {
      return notify(remove(keys), callback);
    },
    async getAllKeys(): Promise<string[]> {
      const keys = Object.keys(port.read().entries);
      const privateKeys = (await input.fallback?.getAllKeys?.()) ?? [];
      return [...new Set([...keys, ...privateKeys.filter((key) => !isPublic(key))])];
    },
    async clear(callback?: StorageCallback): Promise<void> {
      // Clearing public UI never clears account/private-origin persistence.
      return notify(
        Promise.resolve().then(() =>
          port.mutate((entries) => {
            for (const key of Object.keys(entries)) delete entries[key];
          }),
        ),
        callback,
      );
    },
    async mergeItem(key: string, value: string, callback?: StorageCallback): Promise<void> {
      return storage.multiMerge([[key, value]], callback);
    },
    async multiMerge(
      pairs: readonly [string, string][],
      callback?: StorageCallback,
    ): Promise<void> {
      return notify(
        (async () => {
          const uiPairs = pairs.filter(([key]) => isPublic(key));
          const privatePairs = pairs.filter(([key]) => !isPublic(key));
          if (privatePairs.length) fallback();
          if (uiPairs.length)
            port.mutate((entries) => {
              for (const [key, raw] of uiPairs)
                entries[key] = JSON.stringify(
                  mergeJson(entries[key] ? JSON.parse(entries[key]) : {}, JSON.parse(raw)),
                );
            });
          const merged: [string, string][] = [];
          for (const [key, raw] of privatePairs) {
            const previous = await read(key);
            merged.push([
              key,
              JSON.stringify(mergeJson(previous ? JSON.parse(previous) : {}, JSON.parse(raw))),
            ]);
          }
          if (merged.length) await write(merged);
        })(),
        callback,
      );
    },
    // Writes hit VS Code synchronously. Existing owners retain their own flush timers.
    async flush(): Promise<void> {},
  };
  return storage;
}
function mergeJson(previous: unknown, next: unknown): unknown {
  if (
    !previous ||
    !next ||
    typeof previous !== "object" ||
    typeof next !== "object" ||
    Array.isArray(previous) ||
    Array.isArray(next)
  )
    return next;
  const result: Record<string, unknown> = { ...(previous as Record<string, unknown>) };
  for (const [key, value] of Object.entries(next)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype")
      throw studioPersistenceError("AMBLE_STUDIO_PERSISTENCE_INVALID");
    result[key] = mergeJson(result[key], value);
  }
  return result;
}
