import AsyncStorage from "@/storage/legacy-key-storage";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  PROJECT_GROUPS_STORAGE_KEY,
  ProjectGroupsSchema,
  addProjectToGroup,
  applyProjectDrop,
  createProjectGroup,
  dissolveProjectGroup,
  normalizeProjectGroups,
  removeProjectFromGroup,
  renameProjectGroup,
  reorderProjectGroupMembers,
  setProjectGroupMemberOrder,
  type ProjectGroup,
} from "./state";

export * from "./state";

interface ProjectGroupsState {
  groups: ProjectGroup[];
  applyProjectDrop(sourceKey: string, targetKey: string): void;
  addToGroup(groupId: string, key: string): void;
  removeFromGroup(groupId: string, key: string): void;
  createGroupForProject(key: string): void;
  dissolveGroup(groupId: string): void;
  renameGroup(groupId: string, name: string): void;
  reorderMembers(groupId: string, sourceKey: string, targetKey: string): void;
  setMemberOrder(groupId: string, keys: readonly string[]): void;
}

export function createProjectGroups(storage: StateStorage) {
  return create<ProjectGroupsState>()(
    persist(
      (set) => ({
        groups: [],
        applyProjectDrop: (sourceKey, targetKey) =>
          set((state) => ({ groups: applyProjectDrop(state.groups, sourceKey, targetKey) })),
        addToGroup: (groupId, key) =>
          set((state) => ({ groups: addProjectToGroup(state.groups, groupId, key) })),
        removeFromGroup: (groupId, key) =>
          set((state) => ({ groups: removeProjectFromGroup(state.groups, groupId, key) })),
        createGroupForProject: (key) =>
          set((state) => ({ groups: createProjectGroup(state.groups, key) })),
        dissolveGroup: (groupId) =>
          set((state) => ({ groups: dissolveProjectGroup(state.groups, groupId) })),
        renameGroup: (groupId, name) =>
          set((state) => ({ groups: renameProjectGroup(state.groups, groupId, name) })),
        reorderMembers: (groupId, sourceKey, targetKey) =>
          set((state) => ({
            groups: reorderProjectGroupMembers(state.groups, groupId, sourceKey, targetKey),
          })),
        setMemberOrder: (groupId, keys) =>
          set((state) => ({
            groups: setProjectGroupMemberOrder(state.groups, groupId, keys),
          })),
      }),
      {
        name: PROJECT_GROUPS_STORAGE_KEY,
        storage: createValidatedPersistStorage(storage, ProjectGroupsSchema),
        partialize: ({ groups }) => ({ groups }),
        merge: (saved, current) => {
          const parsed = ProjectGroupsSchema.safeParse(saved);
          return parsed.success
            ? { ...current, groups: normalizeProjectGroups(parsed.data.groups) }
            : current;
        },
      },
    ),
  );
}

export const useProjectGroups = createProjectGroups(AsyncStorage);

const subscribeHydration = (notify: () => void) => {
  const start = useProjectGroups.persist.onHydrate(notify);
  const finish = useProjectGroups.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};

export function useProjectGroupsReady(): boolean {
  return useSyncExternalStore(
    subscribeHydration,
    useProjectGroups.persist.hasHydrated,
    () => false,
  );
}
