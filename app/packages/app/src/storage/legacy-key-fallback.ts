import { PREVIOUS_STORAGE_KEY_BASES } from "@amble/protocol/bots-compat-aliases";

/**
 * COMPAT(botsStorageKeys): added in 0.2.4. The Bots device keys changed from `amble-song-<name>`
 * (`amble-music-host-sync-v1` for host sync) to `amble-bot-<name>`. A current key therefore also
 * finds what 0.2.3 wrote.
 * The first read of a value found under a former key copies it to the current key; the former key
 * is left in place so a downgrade still sees the person's data. A removal clears every spelling.
 */
export function previousStorageKeys(key: string): string[] {
  const keys: string[] = [];
  if (key.startsWith("amble-")) {
    const rest = key.slice("amble-".length);
    const colon = rest.indexOf(":");
    const base = colon === -1 ? rest : rest.slice(0, colon);
    const suffix = colon === -1 ? "" : rest.slice(colon);
    const previousBase = PREVIOUS_STORAGE_KEY_BASES[base];
    if (previousBase !== undefined) {
      keys.push(`amble-${previousBase}${suffix}`);
    }
  }
  return keys;
}

export interface LegacyKeyStorageBase {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
  removeItem(key: string): Promise<unknown>;
}

/** Wrap a key-value storage so a current key also finds, and removes, its pre-rename spelling. */
export function withLegacyKeyFallback<T extends LegacyKeyStorageBase>(storage: T): T {
  return new Proxy(storage, {
    get(target, property, receiver) {
      if (property === "getItem") {
        return async (key: string) => {
          const current = await target.getItem(key);
          if (current !== null) return current;
          for (const previous of previousStorageKeys(key)) {
            const value = await target.getItem(previous);
            if (value === null) continue;
            if (previous.startsWith("amble-")) {
              // One-way, idempotent: the current key is written only when it is still empty.
              try {
                if ((await target.getItem(key)) === null) await target.setItem(key, value);
              } catch {
                // The value is still returned; the copy is retried on the next read.
              }
            }
            return value;
          }
          return null;
        };
      }
      if (property === "removeItem") {
        return async (key: string) => {
          for (const previous of previousStorageKeys(key)) await target.removeItem(previous);
          return target.removeItem(key);
        };
      }
      const value = Reflect.get(target, property, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
