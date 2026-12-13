import type { ProjectDropPlacement } from "./project-group-drop";

export interface ProjectDragItem {
  id: string;
  label: string;
  groupId?: string;
  groupLabel?: string;
}

/** What to draw, and on which cell. A group's own cell wraps its header and its members. */
export type ProjectDropIndicator =
  | { kind: "line"; anchorId: string; edge: "top" | "bottom"; inside: boolean }
  | { kind: "into"; anchorId: string };

export interface ProjectDropFeedback {
  indicator: ProjectDropIndicator;
  action: "create" | "join" | "before" | "after" | "leave" | "insert";
  placement: ProjectDropPlacement;
  sourceLabel: string;
  targetLabel: string;
  groupLabel?: string;
  ready: boolean;
}

/**
 * Whether a drop in the middle of `target` can group at all. Where it cannot (a dragged group, or
 * a sibling in the same group) the whole row splits into above and below, so there is no dead zone.
 */
export function canGroupProjects(source: ProjectDragItem, target: ProjectDragItem): boolean {
  if (source.id.startsWith("group:")) return false;
  return !source.groupId || source.groupId !== target.groupId;
}

/**
 * Dropping onto a member joins its group, and a dragged group lands beside a whole group, so both
 * are drawn on the group's cell rather than on the member under the pointer.
 */
function projectDropIndicator(
  source: ProjectDragItem,
  target: ProjectDragItem,
  placement: ProjectDropPlacement,
): ProjectDropIndicator {
  const groupCell = target.groupId ? `group:${target.groupId}` : target.id;
  if (placement === "center") return { kind: "into", anchorId: groupCell };
  const inside = Boolean(target.groupId) && !source.id.startsWith("group:");
  return {
    kind: "line",
    anchorId: inside ? target.id : groupCell,
    edge: placement === "before" ? "top" : "bottom",
    inside,
  };
}

/** Describe the existing drop model, including membership changes at member edges. */
export function projectDropFeedback(
  source: ProjectDragItem,
  target: ProjectDragItem,
  placement: ProjectDropPlacement,
  ready: boolean,
): ProjectDropFeedback | null {
  if (source.id === target.id) return null;
  const sourceIsGroup = source.id.startsWith("group:");
  const targetIsGroup = target.id.startsWith("group:");
  const targetGroupId = targetIsGroup ? target.id.slice(6) : target.groupId;
  const groupLabel = targetIsGroup ? target.label : target.groupLabel;
  const base = {
    indicator: projectDropIndicator(source, target, placement),
    placement,
    sourceLabel: source.label,
    targetLabel: target.label,
    ready,
  };
  if (sourceIsGroup && targetGroupId === source.id.slice(6)) return null;
  if (placement === "center") {
    if (sourceIsGroup || (targetGroupId && targetGroupId === source.groupId)) return null;
    return { ...base, action: targetGroupId ? "join" : "create", groupLabel };
  }
  if (!sourceIsGroup && !targetIsGroup && targetGroupId) {
    return { ...base, action: "insert", groupLabel };
  }
  if (source.groupId) return { ...base, action: "leave" };
  return { ...base, action: placement, targetLabel: groupLabel ?? target.label };
}
