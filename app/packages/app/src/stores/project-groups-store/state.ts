import { z } from "zod";

/**
 * Client-local project grouping, shared by the compact quick launcher and the desktop
 * sidebar. The storage key keeps its original launcher name so choices saved before the
 * sidebar consumed this store still load.
 */
export const PROJECT_GROUPS_STORAGE_KEY = "amble-quick-launcher-groups-v1";
export const PROJECT_GROUP_NAME_MAX_LENGTH = 60;
export const DEFAULT_PROJECT_GROUP_NAME = "Group";

export interface ProjectGroup {
  id: string;
  name: string;
  keys: string[];
}

const ProjectGroupSchema = z.strictObject({
  id: z.string().min(1).max(64),
  name: z.string().max(PROJECT_GROUP_NAME_MAX_LENGTH),
  keys: z.array(z.string().min(1).max(2048)).max(128),
});

export const ProjectGroupsSchema = z.strictObject({
  groups: z.array(ProjectGroupSchema).max(256),
});

export function generateProjectGroupId(): string {
  return `group_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

export function resolveProjectGroupName(group: Pick<ProjectGroup, "name">): string {
  const trimmed = group.name.trim();
  return trimmed.length > 0 ? trimmed : DEFAULT_PROJECT_GROUP_NAME;
}

export function groupByMemberKey(groups: readonly ProjectGroup[]): Map<string, ProjectGroup> {
  const membership = new Map<string, ProjectGroup>();
  for (const group of groups) {
    for (const key of group.keys) {
      if (!membership.has(key)) membership.set(key, group);
    }
  }
  return membership;
}

export function findGroupForMember(
  groups: readonly ProjectGroup[],
  key: string,
): ProjectGroup | undefined {
  return groups.find((group) => group.keys.includes(key));
}

/**
 * One key belongs to one group and ids are unique. A group may hold a single project:
 * a group is created around the project it starts from, and later additions or drag
 * interactions grow it. Explicit removal is what returns a survivor to the grid.
 */
export function normalizeProjectGroups(groups: readonly ProjectGroup[]): ProjectGroup[] {
  const seenIds = new Set<string>();
  const claimedKeys = new Set<string>();
  const normalized: ProjectGroup[] = [];
  for (const group of groups) {
    if (seenIds.has(group.id)) continue;
    const keys = group.keys.filter((key) => !claimedKeys.has(key));
    if (keys.length === 0) continue;
    seenIds.add(group.id);
    for (const key of keys) claimedKeys.add(key);
    normalized.push({ id: group.id, name: group.name, keys });
  }
  return normalized;
}

function withoutMember(groups: readonly ProjectGroup[], key: string): ProjectGroup[] {
  return groups.map((group) =>
    group.keys.includes(key)
      ? {
          id: group.id,
          name: group.name,
          keys: group.keys.filter((candidate) => candidate !== key),
        }
      : group,
  );
}

function insertAfter(keys: readonly string[], member: string, anchor: string): string[] {
  const next = keys.filter((key) => key !== member);
  const anchorIndex = next.indexOf(anchor);
  if (anchorIndex === -1) return [...next, member];
  next.splice(anchorIndex + 1, 0, member);
  return next;
}

/** Drag a project onto a project: the target's group absorbs the source, or a new group forms. */
export function applyProjectDrop(
  groups: readonly ProjectGroup[],
  sourceKey: string,
  targetKey: string,
  createGroupId: () => string = generateProjectGroupId,
): ProjectGroup[] {
  if (sourceKey === targetKey) return [...groups];
  const targetGroup = findGroupForMember(groups, targetKey);
  const sourceGroup = findGroupForMember(groups, sourceKey);
  if (targetGroup) {
    const released = withoutMember(groups, sourceKey);
    return normalizeProjectGroups(
      released.map((group) =>
        group.id === targetGroup.id
          ? {
              id: group.id,
              name: group.name,
              keys: insertAfter(group.keys, sourceKey, targetKey),
            }
          : group,
      ),
    );
  }
  if (sourceGroup) {
    return normalizeProjectGroups([
      ...withoutMember(groups, sourceKey),
      { id: createGroupId(), name: "", keys: [targetKey, sourceKey] },
    ]);
  }
  return normalizeProjectGroups([
    ...groups,
    { id: createGroupId(), name: "", keys: [targetKey, sourceKey] },
  ]);
}

/** Drag a project onto a group tile. */
export function addProjectToGroup(
  groups: readonly ProjectGroup[],
  groupId: string,
  key: string,
): ProjectGroup[] {
  const target = groups.find((group) => group.id === groupId);
  if (!target || target.keys.includes(key)) return [...groups];
  const released = withoutMember(groups, key);
  return normalizeProjectGroups(
    released.map((group) =>
      group.id === groupId ? { id: group.id, name: group.name, keys: [...group.keys, key] } : group,
    ),
  );
}

/**
 * Removing a member from an unnamed two-project group dissolves the group. A named
 * group retains its remaining member and saved name until explicitly dissolved.
 */
export function removeProjectFromGroup(
  groups: readonly ProjectGroup[],
  groupId: string,
  key: string,
): ProjectGroup[] {
  const next = groups.map((group) =>
    group.id === groupId
      ? { ...group, keys: group.keys.filter((candidate) => candidate !== key) }
      : group,
  );
  return normalizeProjectGroups(next).filter(
    (group) => group.keys.length >= 2 || group.name.trim().length > 0,
  );
}

/** Start a group around one project; it grows through Move to group or drag. */
export function createProjectGroup(
  groups: readonly ProjectGroup[],
  key: string,
  createGroupId: () => string = generateProjectGroupId,
): ProjectGroup[] {
  const released = withoutMember(groups, key);
  return normalizeProjectGroups([...released, { id: createGroupId(), name: "", keys: [key] }]);
}

export function dissolveProjectGroup(
  groups: readonly ProjectGroup[],
  groupId: string,
): ProjectGroup[] {
  return groups.filter((group) => group.id !== groupId);
}

export function renameProjectGroup(
  groups: readonly ProjectGroup[],
  groupId: string,
  name: string,
): ProjectGroup[] {
  const trimmed = name.trim().slice(0, PROJECT_GROUP_NAME_MAX_LENGTH);
  return groups.map((group) => (group.id === groupId ? { ...group, name: trimmed } : group));
}

/** Drag a folder member onto a sibling to put it right after that sibling. */
export function reorderProjectGroupMembers(
  groups: readonly ProjectGroup[],
  groupId: string,
  sourceKey: string,
  targetKey: string,
): ProjectGroup[] {
  if (sourceKey === targetKey) return [...groups];
  return normalizeProjectGroups(
    groups.map((group) =>
      group.id === groupId
        ? { ...group, keys: insertAfter(group.keys, sourceKey, targetKey) }
        : group,
    ),
  );
}

/** Persist the full member order a list drag produced, keeping hidden members as a remainder. */
export function setProjectGroupMemberOrder(
  groups: readonly ProjectGroup[],
  groupId: string,
  keys: readonly string[],
): ProjectGroup[] {
  const seen = new Set<string>();
  const order: string[] = [];
  for (const key of keys) {
    const trimmed = key.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    order.push(trimmed);
  }
  return normalizeProjectGroups(
    groups.map((group) => {
      if (group.id !== groupId) return group;
      const remainder = group.keys.filter((key) => !seen.has(key));
      return { ...group, keys: [...order, ...remainder] };
    }),
  );
}

export function projectGroupEntryKey(groupId: string): string {
  return `group:${groupId}`;
}

export type GroupedEntry<T> =
  | { kind: "project"; item: T }
  | { kind: "group"; group: ProjectGroup; members: T[] };

/**
 * One entry per group at the position of its first visible member, and one entry per
 * project outside a group. A group whose members are all hidden disappears without
 * deleting the stored grouping.
 */
export function buildGroupedEntries<T>(input: {
  items: readonly T[];
  keyOf: (item: T) => string;
  groups: readonly ProjectGroup[];
}): GroupedEntry<T>[] {
  const itemByKey = new Map(input.items.map((item) => [input.keyOf(item), item]));
  const membership = groupByMemberKey(input.groups);
  const emittedGroupIds = new Set<string>();
  const emittedItemKeys = new Set<string>();
  const entries: GroupedEntry<T>[] = [];

  const emitGroup = (group: ProjectGroup) => {
    if (emittedGroupIds.has(group.id)) return;
    const members = group.keys
      .map((key) => itemByKey.get(key))
      .filter((member): member is T => member !== undefined);
    if (members.length === 0) return;
    emittedGroupIds.add(group.id);
    for (const key of group.keys) emittedItemKeys.add(key);
    entries.push({ kind: "group", group, members });
  };

  for (const item of input.items) {
    const key = input.keyOf(item);
    if (emittedItemKeys.has(key)) continue;
    const group = membership.get(key);
    if (group) {
      emitGroup(group);
      continue;
    }
    emittedItemKeys.add(key);
    entries.push({ kind: "project", item });
  }
  for (const group of input.groups) emitGroup(group);
  return entries;
}
