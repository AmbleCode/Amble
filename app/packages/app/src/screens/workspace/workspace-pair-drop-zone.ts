import type { ActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { parseWorkspacePairDragData, WORKSPACE_PAIR_DRAG_TYPE } from "./workspace-pair-store";

export type WorkspacePairDropSide = "left" | "right";

export function workspacePairSideAt(rect: DOMRect, clientX: number): WorkspacePairDropSide | null {
  if (rect.width < 320) return null;
  const x = clientX - rect.left;
  if (x < 0 || x > rect.width) return null;
  if (x < rect.width * 0.28) return "left";
  if (x > rect.width * 0.72) return "right";
  return null;
}

export function attachWorkspacePairDropZone(
  element: HTMLElement,
  input: {
    primary: ActiveWorkspaceSelection;
    exists(selection: ActiveWorkspaceSelection): boolean;
    hover(side: WorkspacePairDropSide | null): void;
    drop(selection: ActiveWorkspaceSelection, side: WorkspacePairDropSide): void;
  },
): () => void {
  const over = (event: DragEvent) => {
    if (!Array.from(event.dataTransfer?.types ?? []).includes(WORKSPACE_PAIR_DRAG_TYPE)) return;
    const side = workspacePairSideAt(element.getBoundingClientRect(), event.clientX);
    input.hover(side);
    if (side) event.preventDefault();
  };
  const drop = (event: DragEvent) => {
    input.hover(null);
    const side = workspacePairSideAt(element.getBoundingClientRect(), event.clientX);
    if (!side) return;
    const selection = parseWorkspacePairDragData(
      event.dataTransfer?.getData(WORKSPACE_PAIR_DRAG_TYPE) ?? "",
    );
    if (
      !selection ||
      (selection.serverId === input.primary.serverId &&
        selection.workspaceId === input.primary.workspaceId) ||
      !input.exists(selection)
    )
      return;
    event.preventDefault();
    input.drop(selection, side);
  };
  const end = () => input.hover(null);
  element.addEventListener("dragover", over);
  element.addEventListener("drop", drop);
  window.addEventListener("dragend", end);
  return () => {
    element.removeEventListener("dragover", over);
    element.removeEventListener("drop", drop);
    window.removeEventListener("dragend", end);
  };
}
