import type { ProjectDropPlacement } from "./project-group-drop";

export interface ProjectDragItem {
  id: string;
  label: string;
  groupId?: string;
  groupLabel?: string;
}

export interface ProjectDropFeedback {
  action: "create" | "join" | "before" | "after" | "leave" | "insert";
  placement: ProjectDropPlacement;
  sourceLabel: string;
  targetLabel: string;
  groupLabel?: string;
  ready: boolean;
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
  const base = { placement, sourceLabel: source.label, targetLabel: target.label, ready };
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
