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

const GROUP_EDGE_PX = 10;

/** Read a pointer's height within a cell as a place above, below or inside it. */
export function projectDropPlacementAt(
  id: string,
  offsetY: number,
  height: number,
  canGroup = true,
): ProjectDropPlacement {
  if (!canGroup) return offsetY < height / 2 ? "before" : "after";
  // An expanded group cell includes its members. Keep the header itself a
  // useful center target; edge insertion remains available at either end.
  if (id.startsWith("group:") && height > 60) {
    if (offsetY < GROUP_EDGE_PX) return "before";
    return height - offsetY < GROUP_EDGE_PX ? "after" : "center";
  }
  if (offsetY < height * 0.28) return "before";
  return offsetY > height * 0.72 ? "after" : "center";
}

/** Prefer a member over the larger group containing it; the source is never its own target. */
export function resolveNativeProjectDragHover(
  rects: readonly ProjectDragTargetRect[],
  sourceId: string,
  x: number,
  y: number,
  canGroup: (targetId: string) => boolean = () => true,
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
  return {
    id: target.id,
    rect: target,
    placement: projectDropPlacementAt(target.id, y - target.y, target.height, canGroup(target.id)),
  };
}
