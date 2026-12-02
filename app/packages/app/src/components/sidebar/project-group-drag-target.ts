import type { ProjectDropPlacement } from "./project-group-drop";

export interface ProjectDragTargetRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProjectDragHover {
  id: string;
  placement: ProjectDropPlacement;
  rect: ProjectDragTargetRect;
}

/** Prefer a member over the larger group containing it; the source is never its own target. */
export function resolveNativeProjectDragHover(
  rects: readonly ProjectDragTargetRect[],
  sourceId: string,
  x: number,
  y: number,
): ProjectDragHover | null {
  if (
    rects.some(
      (rect) =>
        rect.id === sourceId &&
        x >= rect.x &&
        x <= rect.x + rect.width &&
        y >= rect.y &&
        y <= rect.y + rect.height,
    )
  )
    return null;
  const target = rects
    .filter(
      (rect) =>
        rect.id !== sourceId &&
        rect.width > 0 &&
        rect.height > 0 &&
        x >= rect.x &&
        x <= rect.x + rect.width &&
        y >= rect.y &&
        y <= rect.y + rect.height,
    )
    .sort((a, b) => a.width * a.height - b.width * b.height)[0];
  if (!target) return null;
  const relativeY = (y - target.y) / target.height;
  // An expanded group cell includes its members. Keep the header itself a
  // useful center target; edge insertion remains available at either end.
  let placement: ProjectDropPlacement = "center";
  if (target.id.startsWith("group:") && target.height > 60) {
    if (y - target.y < 10) placement = "before";
    else if (target.y + target.height - y < 10) placement = "after";
  } else if (relativeY < 0.28) {
    placement = "before";
  } else if (relativeY > 0.72) {
    placement = "after";
  }
  return {
    id: target.id,
    rect: target,
    placement,
  };
}
