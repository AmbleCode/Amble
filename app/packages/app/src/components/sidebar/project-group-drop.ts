import {
  addProjectToGroup,
  applyProjectDrop,
  findGroupForMember,
  removeProjectFromGroup,
  setProjectGroupMemberOrder,
  type ProjectGroup,
} from "@/stores/project-groups-store";
import { mergeWithRemainder } from "@/utils/sidebar-reorder";

export type ProjectDropPlacement = "before" | "center" | "after";
export type ProjectDropEntry =
  | { kind: "project"; key: string }
  | { kind: "group"; groupId: string; keys: readonly string[] };

export interface ProjectGroupDropInput {
  entries: readonly ProjectDropEntry[];
  groups: readonly ProjectGroup[];
  savedOrder: readonly string[];
  sourceId: string;
  targetId: string;
  placement: ProjectDropPlacement;
  createGroupId?: () => string;
}

export interface ProjectGroupDropResult {
  groups: ProjectGroup[];
  projectOrder: string[];
}

export function projectDragId(key: string): string {
  return `project:${key}`;
}

export function groupDragId(id: string): string {
  return `group:${id}`;
}

function parseDragId(value: string): { kind: "project" | "group"; key: string } | null {
  if (value.startsWith("project:")) return { kind: "project", key: value.slice(8) };
  if (value.startsWith("group:")) return { kind: "group", key: value.slice(6) };
  return null;
}

function moveBlock(
  ordered: readonly string[],
  source: readonly string[],
  target: readonly string[],
  placement: "before" | "after",
): string[] {
  const moving = source.filter((key) => ordered.includes(key));
  const movingSet = new Set(moving);
  const remaining = ordered.filter((key) => !movingSet.has(key));
  const anchor = placement === "before" ? target[0] : target[target.length - 1];
  const anchorIndex = anchor ? remaining.indexOf(anchor) : -1;
  if (anchorIndex < 0) return [...ordered];
  remaining.splice(anchorIndex + (placement === "after" ? 1 : 0), 0, ...moving);
  return remaining;
}

function reorderMemberKeys(
  keys: readonly string[],
  sourceKey: string,
  targetKey: string,
  placement: "before" | "after",
): string[] {
  const remaining = keys.filter((key) => key !== sourceKey);
  const index = remaining.indexOf(targetKey);
  if (index < 0) return [...keys];
  remaining.splice(index + (placement === "after" ? 1 : 0), 0, sourceKey);
  return remaining;
}

interface ResolvedDrop {
  source: { kind: "project" | "group"; key: string };
  target: { kind: "project" | "group"; key: string };
  sourceGroup: ProjectGroup | undefined;
  targetGroup: ProjectGroup | undefined;
  targetEntry: ProjectDropEntry | undefined;
  sourceKeys: readonly string[];
  ordered: string[];
}

function resolveDrop(input: ProjectGroupDropInput): ResolvedDrop | null {
  const source = parseDragId(input.sourceId);
  const target = parseDragId(input.targetId);
  if (!source || !target || input.sourceId === input.targetId) return null;
  const sourceEntry = input.entries.find(
    (entry) =>
      entry.kind === source.kind &&
      (entry.kind === "project" ? entry.key : entry.groupId) === source.key,
  );
  const sourceGroup =
    source.kind === "project" ? findGroupForMember(input.groups, source.key) : undefined;
  let sourceKeys: readonly string[] = [];
  if (source.kind === "project") sourceKeys = [source.key];
  if (source.kind === "group" && sourceEntry?.kind === "group") sourceKeys = sourceEntry.keys;
  if (sourceKeys.length === 0) return null;
  const targetGroup =
    target.kind === "group"
      ? input.groups.find((group) => group.id === target.key)
      : findGroupForMember(input.groups, target.key);
  const targetEntry = input.entries.find(
    (entry) =>
      entry.kind === target.kind &&
      (entry.kind === "project" ? entry.key : entry.groupId) === target.key,
  );
  if (!targetEntry && !targetGroup) return null;
  if (source.kind === "group" && targetGroup?.id === source.key) return null;
  const ordered = input.entries.flatMap((entry) =>
    entry.kind === "project" ? [entry.key] : [...entry.keys],
  );
  if (source.kind === "project" && !ordered.includes(source.key)) return null;
  if (target.kind === "project" && !ordered.includes(target.key)) return null;
  return { source, target, sourceGroup, targetGroup, targetEntry, sourceKeys, ordered };
}

function centerDrop(
  input: ProjectGroupDropInput,
  drop: ResolvedDrop,
): ProjectGroupDropResult | null {
  const { source, target, sourceGroup, targetGroup, sourceKeys, ordered } = drop;
  if (source.kind !== "project") return null;
  if (target.kind === "group") {
    if (!targetGroup || targetGroup.id === sourceGroup?.id) return null;
    return {
      groups: addProjectToGroup(input.groups, targetGroup.id, source.key),
      projectOrder: moveBlock(ordered, sourceKeys, targetGroup.keys, "after"),
    };
  }
  if (targetGroup && targetGroup.id === sourceGroup?.id) return null;
  return {
    groups: applyProjectDrop(input.groups, source.key, target.key, input.createGroupId),
    projectOrder: moveBlock(ordered, sourceKeys, [target.key], "after"),
  };
}

function memberEdgeDrop(
  input: ProjectGroupDropInput,
  drop: ResolvedDrop,
): ProjectGroupDropResult | null {
  const { source, target, sourceGroup, targetGroup, sourceKeys, ordered } = drop;
  if (source.kind !== "project" || target.kind !== "project" || !targetGroup) return null;
  let groups = [...input.groups];
  if (sourceGroup?.id !== targetGroup.id) {
    groups = addProjectToGroup(groups, targetGroup.id, source.key);
  }
  const updated = groups.find((group) => group.id === targetGroup.id);
  if (!updated) return null;
  return {
    groups: setProjectGroupMemberOrder(
      groups,
      targetGroup.id,
      reorderMemberKeys(
        updated.keys,
        source.key,
        target.key,
        input.placement as "before" | "after",
      ),
    ),
    projectOrder: moveBlock(
      ordered,
      sourceKeys,
      [target.key],
      input.placement as "before" | "after",
    ),
  };
}

function edgeDrop(input: ProjectGroupDropInput, drop: ResolvedDrop): ProjectGroupDropResult | null {
  const { source, target, sourceGroup, targetGroup, targetEntry, sourceKeys, ordered } = drop;
  if (input.placement === "center") return null;
  if (target.kind === "project" && targetGroup && source.kind === "project") {
    return memberEdgeDrop(input, drop);
  }
  const groups =
    sourceGroup && source.kind === "project"
      ? removeProjectFromGroup(input.groups, sourceGroup.id, source.key)
      : [...input.groups];
  let targetKeys: readonly string[] = targetGroup?.keys ?? [target.key];
  if (target.kind === "group" && targetEntry?.kind === "group") targetKeys = targetEntry.keys;
  return {
    groups,
    projectOrder: moveBlock(ordered, sourceKeys, targetKeys, input.placement),
  };
}

/** Resolve one project drag against the shared group model and existing sidebar order. */
export function applySidebarProjectDrop(
  input: ProjectGroupDropInput,
): ProjectGroupDropResult | null {
  const drop = resolveDrop(input);
  if (!drop) return null;
  const result = input.placement === "center" ? centerDrop(input, drop) : edgeDrop(input, drop);
  if (!result) return null;
  return {
    groups: result.groups,
    projectOrder: mergeWithRemainder({
      currentOrder: [...input.savedOrder],
      reorderedVisibleKeys: result.projectOrder,
    }),
  };
}
