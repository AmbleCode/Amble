import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  EMPTY_ACTIVITY_VIEW_FILTER,
  nextActivityViewFilter,
  isSameActivityViewFilter,
  type ActivityViewFilter,
} from "./view-filter";

const ACTIVITY_VIEW_FILTER_STORAGE_KEY = "activity-view-filter";
const ACTIVITY_VIEW_FILTER_STORE_VERSION = 2;

const ActivityViewFilterPersistedSchema = z.strictObject({
  serverId: z.string().nullable().optional(),
  projectKey: z.string().nullable().optional(),
  workspaceId: z.string().nullable().optional(),
});

export function migrateActivityViewFilterState(persisted: unknown): ActivityViewFilter {
  const result = ActivityViewFilterPersistedSchema.safeParse(persisted);
  if (!result.success) {
    return { ...EMPTY_ACTIVITY_VIEW_FILTER };
  }
  return {
    serverId: result.data.serverId ?? null,
    projectKey: result.data.projectKey ?? null,
    workspaceId: result.data.serverId ? (result.data.workspaceId ?? null) : null,
  };
}

interface ActivityViewFilterStoreState extends ActivityViewFilter {
  /**
   * Pick a computer. The project selection is cleared with it: a project belongs to one computer,
   * and keeping it would let the old scope narrow the new one.
   */
  selectComputer: (serverId: string | null) => void;
  selectProject: (projectKey: string | null) => void;
  clearWorkspace: () => void;
  /** Apply an exact project or workspace deep-link scope atomically. */
  applyScope: (scope: ActivityViewFilter) => void;
  clear: () => void;
  /**
   * Drop a computer that is no longer linked (and its project). Does nothing while no computer is
   * known, so a cold start before hosts hydrate cannot wipe a stored filter.
   */
  reconcile: (serverIds: readonly string[]) => void;
}

/**
 * The Activity screen's computer/project/workspace filter, persisted with the validated store
 * pattern so the selection survives navigating away and back. The same store is what makes the
 * "select a computer, then a project" choice consistent with the Library's header selector.
 */
export const useActivityViewFilter = create<ActivityViewFilterStoreState>()(
  persist(
    (set) => ({
      ...EMPTY_ACTIVITY_VIEW_FILTER,
      selectComputer: (serverId) =>
        set((state) =>
          state.serverId === serverId && state.projectKey === null && !state.workspaceId
            ? state
            : { serverId, projectKey: null, workspaceId: null },
        ),
      selectProject: (projectKey) =>
        set((state) =>
          state.projectKey === projectKey && !state.workspaceId
            ? state
            : { projectKey, workspaceId: null },
        ),
      clearWorkspace: () => set((state) => (state.workspaceId ? { workspaceId: null } : state)),
      applyScope: (scope) =>
        set((state) =>
          isSameActivityViewFilter(state, scope)
            ? state
            : {
                serverId: scope.serverId,
                projectKey: scope.projectKey,
                workspaceId: scope.serverId ? (scope.workspaceId ?? null) : null,
              },
        ),
      clear: () =>
        set((state) =>
          state.serverId === null && state.projectKey === null && !state.workspaceId
            ? state
            : { ...EMPTY_ACTIVITY_VIEW_FILTER },
        ),
      reconcile: (serverIds) =>
        set((state) => {
          if (serverIds.length === 0) {
            return state;
          }
          return nextActivityViewFilter(state, { serverIds }) ?? state;
        }),
    }),
    {
      name: ACTIVITY_VIEW_FILTER_STORAGE_KEY,
      version: ACTIVITY_VIEW_FILTER_STORE_VERSION,
      storage: createValidatedPersistStorage(AsyncStorage, ActivityViewFilterPersistedSchema),
      partialize: (state) => ({
        serverId: state.serverId,
        projectKey: state.projectKey,
        workspaceId: state.workspaceId ?? null,
      }),
      migrate: migrateActivityViewFilterState,
    },
  ),
);
