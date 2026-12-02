import { NO_WAKE, type WakeGrant } from "./contract";
import { normalizeWakeGrant } from "./grant-cache";

export const HOST_WAKE_STORAGE_KEY = "amble-host-wake-v1";
const MAX_SAVED_HOSTS = 128;
const MAX_STORAGE_LENGTH = 256_000;

export interface WakeStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

interface SavedWake {
  userId: string;
  serverId: string;
  grant: WakeGrant;
}

function identity(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 256;
}

function decode(raw: string | null): SavedWake[] {
  if (!raw || raw.length > MAX_STORAGE_LENGTH) return [];
  try {
    const value = JSON.parse(raw);
    if (value?.version !== 1 || !Array.isArray(value.entries)) return [];
    return value.entries.slice(-MAX_SAVED_HOSTS).flatMap((entry: Partial<SavedWake> | null) => {
      if (!identity(entry?.userId) || !identity(entry?.serverId)) return [];
      const grant = normalizeWakeGrant(entry.grant);
      return grant.allowed && grant.targets.length > 0
        ? [{ userId: entry.userId, serverId: entry.serverId, grant }]
        : [];
    });
  } catch {
    return [];
  }
}

/** Metadata only; the account owner retains credentials and sign-in authority.
 * One serialized storage lane keeps deletion behind an already-started write.
 * An epoch also prevents queued pre-signout writes from restoring removed data.
 */
export function createHostWakePersistence(storage: WakeStorage) {
  let entries: SavedWake[] | null = null;
  let epoch = 0;
  let lane: Promise<unknown> = Promise.resolve();
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = lane.then(operation);
    lane = result.catch(() => undefined);
    return result;
  }
  async function load(): Promise<SavedWake[]> {
    if (entries !== null) return entries;
    const generation = epoch;
    const saved = decode(await storage.getItem(HOST_WAKE_STORAGE_KEY));
    if (generation === epoch) entries = saved;
    return entries ?? [];
  }
  async function write(next: SavedWake[]): Promise<void> {
    entries = next;
    if (next.length === 0) await storage.removeItem(HOST_WAKE_STORAGE_KEY);
    else
      await storage.setItem(HOST_WAKE_STORAGE_KEY, JSON.stringify({ version: 1, entries: next }));
  }
  return {
    read(userId: string, serverId: string): Promise<WakeGrant> {
      return enqueue(async () => {
        const saved = await load();
        return (
          saved.find((entry) => entry.userId === userId && entry.serverId === serverId)?.grant ??
          NO_WAKE
        );
      }).catch(() => NO_WAKE);
    },
    save(userId: string, serverId: string, input: WakeGrant): Promise<void> {
      const generation = epoch;
      const grant = normalizeWakeGrant(input);
      if (!identity(userId) || !identity(serverId) || !grant.allowed || grant.targets.length === 0)
        return Promise.resolve();
      return enqueue(async () => {
        const saved = await load();
        if (generation !== epoch) return;
        const next = saved.filter((entry) => entry.serverId !== serverId);
        next.push({ userId, serverId, grant });
        await write(next.slice(-MAX_SAVED_HOSTS));
      });
    },
    forget(serverId: string): Promise<void> {
      return enqueue(async () =>
        write((await load()).filter((entry) => entry.serverId !== serverId)),
      );
    },
    clear(): Promise<void> {
      epoch += 1;
      entries = [];
      return enqueue(async () => write([]));
    },
  };
}
