// Named groups inside one project in the sidebar. Adapted from Workstream Sidebar
// (https://github.com/JuanRdBO/paseo-workstream-sidebar v1.0.11, b050451, MIT,
// Copyright (c) 2026 Joan Ruiz de Bustillo Ohngemach). See ./NOTICE.md.
import { z } from "zod";

export const WORKSPACE_GROUPS_STORAGE_KEY = "amble-workspace-groups-v1";
export const WORKSPACE_GROUP_NAME_MAX_LENGTH = 60;
const MAX_GROUPS = 256;
const MAX_KEYS = 1024;

/** The same shape as a project folder, so it travels in the existing sidebar sync document. */
export const WorkspaceGroupSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().max(WORKSPACE_GROUP_NAME_MAX_LENGTH),
  keys: z.array(z.string().min(1).max(2048)).max(MAX_KEYS),
});
export const WorkspaceGroupListSchema = z.array(WorkspaceGroupSchema).max(MAX_GROUPS);
export const WorkspaceGroupsSchema = z.strictObject({
  projects: z.record(z.string(), WorkspaceGroupListSchema),
});

export type WorkspaceGroup = z.infer<typeof WorkspaceGroupSchema>;
/** Project view key to its groups, in display order. */
export type WorkspaceGroupsByProject = Readonly<Record<string, WorkspaceGroup[]>>;

/** The fold key, kept with the other folded workspace groups so it syncs with them. */
export function workspaceGroupFoldKey(groupId: string): string {
  return `custom:${groupId}`;
}

export function generateWorkspaceGroupId(): string {
  return `wg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const cleanName = (name: string) => name.trim().slice(0, WORKSPACE_GROUP_NAME_MAX_LENGTH);

function withProject(
  projects: WorkspaceGroupsByProject,
  projectKey: string,
  groups: WorkspaceGroup[],
): WorkspaceGroupsByProject {
  // An emptied project keeps its empty list: that is what tells other devices the last one went.
  return { ...projects, [projectKey]: groups };
}

/** Puts the workspace in that group and no other; a null group leaves it ungrouped. */
export function moveWorkspaceToGroup(
  projects: WorkspaceGroupsByProject,
  projectKey: string,
  workspaceKey: string,
  groupId: string | null,
): WorkspaceGroupsByProject {
  const groups = projects[projectKey];
  if (!groups) return projects;
  if (groupId !== null && !groups.some((group) => group.id === groupId)) return projects;
  const next = [...groups];
  let changed = false;
  groups.forEach((group, index) => {
    const has = group.keys.includes(workspaceKey);
    if (has === (group.id === groupId)) return;
    changed = true;
    const keys = has
      ? group.keys.filter((key) => key !== workspaceKey)
      : [...group.keys, workspaceKey].slice(-MAX_KEYS);
    next[index] = { id: group.id, name: group.name, keys };
  });
  return changed ? withProject(projects, projectKey, next) : projects;
}

export function createWorkspaceGroup(
  projects: WorkspaceGroupsByProject,
  input: { projectKey: string; id: string; name: string; workspaceKey?: string },
): WorkspaceGroupsByProject {
  const name = cleanName(input.name);
  const groups = projects[input.projectKey] ?? [];
  if (!name || groups.length >= MAX_GROUPS) return projects;
  const added = withProject(projects, input.projectKey, [
    ...groups,
    { id: input.id, name, keys: [] },
  ]);
  return input.workspaceKey
    ? moveWorkspaceToGroup(added, input.projectKey, input.workspaceKey, input.id)
    : added;
}

export function renameWorkspaceGroup(
  projects: WorkspaceGroupsByProject,
  projectKey: string,
  groupId: string,
  name: string,
): WorkspaceGroupsByProject {
  const next = cleanName(name);
  const groups = projects[projectKey];
  const index = groups?.findIndex((group) => group.id === groupId) ?? -1;
  if (!next || !groups || index < 0) return projects;
  const renamed = [...groups];
  renamed[index] = { id: groupId, name: next, keys: groups[index]!.keys };
  return withProject(projects, projectKey, renamed);
}

/** Removes only the group. Its workspaces are untouched and show as ungrouped. */
export function deleteWorkspaceGroup(
  projects: WorkspaceGroupsByProject,
  projectKey: string,
  groupId: string,
): WorkspaceGroupsByProject {
  const groups = projects[projectKey];
  if (!groups?.some((group) => group.id === groupId)) return projects;
  return withProject(
    projects,
    projectKey,
    groups.filter((group) => group.id !== groupId),
  );
}

/** Splits a project's rows, already in display order, into ungrouped rows and each group's. */
export function arrangeByWorkspaceGroup<T extends { workspaceKey: string }>(
  items: readonly T[],
  groups: readonly WorkspaceGroup[],
): { ungrouped: T[]; groups: { group: WorkspaceGroup; items: T[] }[] } {
  const owner = new Map<string, number>();
  groups.forEach((group, index) => {
    for (const key of group.keys) if (!owner.has(key)) owner.set(key, index);
  });
  const arranged = groups.map((group) => ({ group, items: [] as T[] }));
  const ungrouped: T[] = [];
  for (const item of items) {
    const index = owner.get(item.workspaceKey);
    if (index === undefined) ungrouped.push(item);
    else arranged[index]!.items.push(item);
  }
  return { ungrouped, groups: arranged };
}

/**
 * Where a dragged row landed in the flat list of one project: the group whose header is the
 * nearest one above it, or ungrouped when there is none.
 */
export function droppedGroupId(
  orderedIds: readonly string[],
  movedId: string,
  groupIdByHeaderId: ReadonlyMap<string, string>,
): string | null {
  for (let index = orderedIds.indexOf(movedId) - 1; index >= 0; index -= 1) {
    const groupId = groupIdByHeaderId.get(orderedIds[index]!);
    if (groupId !== undefined) return groupId;
  }
  return null;
}
