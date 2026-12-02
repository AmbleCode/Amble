import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { AppBadgeModeSchema, type AppBadgeMode } from "@getpaseo/protocol/app-badge";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  MAX_CLEARED_NOTIFICATIONS,
  MAX_LEDGER_CHATS,
  type BadgeLedger,
  type BadgeResolution,
} from "./model";

const ledgerSchema = z.record(
  z.string(),
  z.array(z.object({ agentId: z.string(), waits: z.boolean() })).max(MAX_LEDGER_CHATS),
);
const schema = z.object({
  mode: AppBadgeModeSchema,
  ledger: ledgerSchema.default({}),
  cleared: z.record(z.string(), z.array(z.string()).max(MAX_CLEARED_NOTIFICATIONS)).default({}),
});

export interface AppBadgeState {
  mode: AppBadgeMode;
  ledger: BadgeLedger;
  cleared: Readonly<Record<string, readonly string[]>>;
  /** The latest reading; null until this run has counted once. */
  chats: BadgeLedger | null;
  /** False after the system refused to show a number (permission or launcher). */
  shown: boolean | null;
  setMode(mode: AppBadgeMode): void;
  record(resolution: BadgeResolution): void;
  recordShown(shown: boolean): void;
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function createAppBadgeStore(storage: StateStorage) {
  return create<AppBadgeState>()(
    persist(
      (set) => ({
        mode: "unread",
        ledger: {},
        cleared: {},
        chats: null,
        shown: null,
        setMode: (mode) => set({ mode: AppBadgeModeSchema.parse(mode) }),
        record: (resolution) =>
          set((state) => ({
            // Keep references while nothing changed, so a recount writes and re-registers nothing.
            chats: same(state.chats, resolution.chats) ? state.chats : resolution.chats,
            ledger: same(state.ledger, resolution.ledger) ? state.ledger : resolution.ledger,
            cleared: same(state.cleared, resolution.cleared) ? state.cleared : resolution.cleared,
          })),
        recordShown: (shown) => set({ shown }),
      }),
      {
        name: "amble-app-badge-v1",
        storage: createValidatedPersistStorage(storage, schema),
        partialize: ({ mode, ledger, cleared }) => ({
          mode,
          ledger: ledger as z.infer<typeof ledgerSchema>,
          cleared: cleared as Record<string, string[]>,
        }),
        merge: (saved, current) => {
          const parsed = schema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

export const useAppBadgeStore = createAppBadgeStore(AsyncStorage);

export function waitForAppBadgeStore(): Promise<void> {
  if (useAppBadgeStore.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    const unsubscribe = useAppBadgeStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
