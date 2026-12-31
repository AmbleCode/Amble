import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import {
  WORKSPACE_GROUPS_STORAGE_KEY,
  WorkspaceGroupsSchema,
  createWorkspaceGroup,
  deleteWorkspaceGroup,
  generateWorkspaceGroupId,
  moveWorkspaceToGroup,
  renameWorkspaceGroup,
  type WorkspaceGroupsByProject,
} from "./state";

export * from "./state";

interface WorkspaceGroupsState {
  projects: WorkspaceGroupsByProject;
  createGroup(projectKey: string, name: string, workspaceKey?: string): void;
  renameGroup(projectKey: string, groupId: string, name: string): void;
  deleteGroup(projectKey: string, groupId: string): void;
  moveToGroup(projectKey: string, workspaceKey: string, groupId: string | null): void;
}

export function createWorkspaceGroups(storage: StateStorage) {
  return create<WorkspaceGroupsState>()(
    persist(
      (set) => ({
        projects: {},
        createGroup: (projectKey, name, workspaceKey) =>
          set((state) => ({
            projects: createWorkspaceGroup(state.projects, {
              projectKey,
              id: generateWorkspaceGroupId(),
              name,
              workspaceKey,
            }),
          })),
        renameGroup: (projectKey, groupId, name) =>
          set((state) => ({
            projects: renameWorkspaceGroup(state.projects, projectKey, groupId, name),
          })),
        deleteGroup: (projectKey, groupId) =>
          set((state) => ({
            projects: deleteWorkspaceGroup(state.projects, projectKey, groupId),
          })),
        moveToGroup: (projectKey, workspaceKey, groupId) =>
          set((state) => ({
            projects: moveWorkspaceToGroup(state.projects, projectKey, workspaceKey, groupId),
          })),
      }),
      {
        name: WORKSPACE_GROUPS_STORAGE_KEY,
        storage: createValidatedPersistStorage(storage, WorkspaceGroupsSchema),
        partialize: ({ projects }) => ({ projects }),
        merge: (saved, current) => {
          const parsed = WorkspaceGroupsSchema.safeParse(saved);
          return parsed.success ? { ...current, projects: parsed.data.projects } : current;
        },
      },
    ),
  );
}

export const useWorkspaceGroups = createWorkspaceGroups(AsyncStorage);
