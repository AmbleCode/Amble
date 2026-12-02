import type { PersistStorage } from "zustand/middleware";
import type { z } from "zod";
import type { PersistedDraftStoreSchema } from "./migration";

type PersistedState = z.infer<typeof PersistedDraftStoreSchema>;
type PersistedRecord = NonNullable<PersistedState["drafts"]>[string];

interface LockPort {
  request(name: string, callback: () => Promise<void>): Promise<void>;
}

function recordOrder(record: PersistedRecord | null | undefined): [number, number] {
  if (!record) return [-Infinity, -Infinity];
  return [
    typeof record.updatedAt === "number" ? record.updatedAt : -Infinity,
    typeof record.version === "number" ? record.version : -Infinity,
  ];
}

function newest(
  incoming: PersistedRecord | null | undefined,
  stored: PersistedRecord | null | undefined,
): PersistedRecord | null | undefined {
  if (!incoming) return stored ?? incoming;
  if (!stored) return incoming;
  const [incomingTime, incomingVersion] = recordOrder(incoming);
  const [storedTime, storedVersion] = recordOrder(stored);
  return storedTime > incomingTime ||
    (storedTime === incomingTime && storedVersion > incomingVersion)
    ? stored
    : incoming;
}

/** Merge desktop-window checkpoints under one origin lock so stale windows keep newer drafts. */
export function createWindowMergedDraftStorage(
  storage: PersistStorage<PersistedState>,
  locks: LockPort | null,
): PersistStorage<PersistedState> {
  const localSnapshots = new Map<string, PersistedState>();
  return {
    getItem: async (name) => {
      const value = await storage.getItem(name);
      localSnapshots.set(name, value?.state ?? {});
      return value;
    },
    removeItem: (name) => {
      localSnapshots.delete(name);
      return storage.removeItem(name);
    },
    setItem: async (name, value) => {
      const previous = localSnapshots.get(name);
      const removedKeys = previous
        ? Object.keys(previous.drafts ?? {}).filter((key) => !(key in (value.state.drafts ?? {})))
        : [];
      const removedCreateModalDraft =
        previous?.createModalDraft != null && value.state.createModalDraft == null;
      localSnapshots.set(name, value.state);
      const write = async () => {
        const stored = await storage.getItem(name);
        if (!stored) {
          await storage.setItem(name, value);
          return;
        }
        const drafts: NonNullable<PersistedState["drafts"]> = {
          ...(stored.state.drafts ?? {}),
        };
        for (const [key, incoming] of Object.entries(value.state.drafts ?? {})) {
          const selected = newest(incoming, drafts[key]);
          if (selected) drafts[key] = selected;
        }
        for (const key of removedKeys) delete drafts[key];
        await storage.setItem(name, {
          ...value,
          state: {
            ...value.state,
            drafts,
            createModalDraft: removedCreateModalDraft
              ? null
              : (newest(value.state.createModalDraft, stored.state.createModalDraft) ?? null),
          },
        });
      };
      if (locks) await locks.request(`paseo-drafts:${name}`, write);
      else await write();
    },
  };
}
