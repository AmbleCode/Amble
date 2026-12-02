import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

const MOBILE_HOST_SELECTION_STORAGE_KEY = "mobile-host-selection";
const MOBILE_HOST_SELECTION_STORE_VERSION = 1;

const MobileHostSelectionPersistedStateSchema = z.strictObject({
  serverIds: z.array(z.string()).optional(),
  // COMPAT(mobileHostSingleSelect): pre-multi-select persisted a single `serverId`.
  serverId: z.string().nullable().optional(),
});

type MobileHostSelectionPersistedState = z.infer<typeof MobileHostSelectionPersistedStateSchema>;

function readPersistedServerIds(persisted: MobileHostSelectionPersistedState): string[] {
  if (persisted.serverIds) return [...new Set(persisted.serverIds)];
  if (persisted.serverId) return [persisted.serverId];
  return [];
}

export function migrateMobileHostSelectionState(persisted: unknown): { serverIds: string[] } {
  const result = MobileHostSelectionPersistedStateSchema.safeParse(persisted);
  if (!result.success) return { serverIds: [] };
  return { serverIds: readPersistedServerIds(result.data) };
}

interface MobileHostSelectionState {
  serverIds: string[];
  /** First selected host, for single-host consumers. Null when nothing is selected yet. */
  serverId: string | null;
  select(serverId: string): void;
  toggle(serverId: string): void;
  setSelected(serverIds: readonly string[]): void;
  reconcile(serverIds: readonly string[]): void;
}

/**
 * Multi-select resolution: keep the intersection of the chosen set with the
 * currently linked hosts. An empty intersection falls back to every linked
 * host so the mobile list never renders empty after a host is removed.
 * The first link is the cold-start default only when nothing was ever chosen;
 * once a set exists it is preserved verbatim.
 */
export function resolveMobileHostSelections(
  current: readonly string[],
  serverIds: readonly string[],
): string[] {
  if (current.length === 0) return [...serverIds];
  const allowed = new Set(serverIds);
  const next = current.filter((id) => allowed.has(id));
  if (next.length > 0) return next;
  return [...serverIds];
}

export function resolveMobileHostSelection(
  current: string | null,
  serverIds: readonly string[],
): string | null {
  if (current && serverIds.includes(current)) return current;
  return serverIds[0] ?? null;
}

function withDerivedSingleId(serverIds: string[]): {
  serverIds: string[];
  serverId: string | null;
} {
  return { serverIds, serverId: serverIds[0] ?? null };
}

function isSameSelection(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/**
 * Resolve a reconcile request to the next stored selection, or `null` when nothing changed.
 *
 * Callers must treat `null` as "keep the current state object". Returning the same reference
 * is what stops a no-op reconcile from invalidating every `serverIds` dependency — which tears
 * down and re-acquires directory demand for each selected host and rebuilds the sidebar.
 */
export function nextMobileHostSelection(
  current: readonly string[],
  serverIds: readonly string[],
): string[] | null {
  const next = resolveMobileHostSelections(current, serverIds);
  return isSameSelection(next, current) ? null : next;
}

export const useMobileHostSelection = create<MobileHostSelectionState>()(
  persist(
    (set) => ({
      serverIds: [],
      serverId: null,
      select: (serverId) =>
        set((state) =>
          state.serverIds.length === 1 && state.serverIds[0] === serverId
            ? state
            : withDerivedSingleId([serverId]),
        ),
      toggle: (serverId) =>
        set((state) => {
          if (state.serverIds.includes(serverId)) {
            // Keep at least one host selected so the mobile list never empties
            // from a single toggle.
            if (state.serverIds.length <= 1) return state;
            return withDerivedSingleId(state.serverIds.filter((id) => id !== serverId));
          }
          return withDerivedSingleId([...state.serverIds, serverId]);
        }),
      setSelected: (serverIds) =>
        set((state) => {
          const next = [...new Set(serverIds)];
          // Identity-preserving: a reconcile/effect that re-selects the same set must not
          // invalidate every downstream `serverIds` dependency and re-subscribe directory
          // demand. See reconcile below.
          if (isSameSelection(next, state.serverIds)) return state;
          return withDerivedSingleId(next);
        }),
      reconcile: (serverIds) =>
        set((state) => {
          const next = nextMobileHostSelection(state.serverIds, serverIds);
          return next ? withDerivedSingleId(next) : state;
        }),
    }),
    {
      name: MOBILE_HOST_SELECTION_STORAGE_KEY,
      version: MOBILE_HOST_SELECTION_STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, MobileHostSelectionPersistedStateSchema),
      partialize: (state) => ({ serverIds: state.serverIds, serverId: state.serverId }),
      merge: (persisted, current) => ({
        ...current,
        ...withDerivedSingleId(
          readPersistedServerIds((persisted as MobileHostSelectionPersistedState) ?? {}),
        ),
      }),
      migrate: migrateMobileHostSelectionState as never,
    },
  ),
);
