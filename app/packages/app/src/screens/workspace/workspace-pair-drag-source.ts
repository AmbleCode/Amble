import type { ActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { areWorkspaceSelectionsEqual } from "./workspace-deck-retention";
import { WORKSPACE_PAIR_DRAG_TYPE } from "./workspace-pair-store";

/**
 * The deck drop zone is a native HTML5 drop target, so the row that offers a workspace beside
 * has to be a native HTML5 drag source. A dnd-kit sensor cannot share that gesture: its
 * constructor adds a window `dragstart` preventDefault, so any mousedown inside a sortable row
 * vetoes the browser's own drag. Reordering therefore lives on its own handle and the row body
 * stays free for the pair drag.
 */
export function canDragWorkspaceBeside(input: {
  isWeb: boolean;
  isCompact: boolean;
  active: ActiveWorkspaceSelection | null;
  selection: ActiveWorkspaceSelection;
}): boolean {
  if (!input.isWeb || input.isCompact || !input.active) return false;
  return !areWorkspaceSelectionsEqual(input.active, input.selection);
}

export function attachWorkspacePairDragSource(
  element: HTMLElement,
  selection: ActiveWorkspaceSelection,
): () => void {
  const start = (event: DragEvent) => {
    const transfer = event.dataTransfer;
    if (!transfer) return;
    transfer.setData(WORKSPACE_PAIR_DRAG_TYPE, JSON.stringify(selection));
    transfer.effectAllowed = "copy";
  };
  element.addEventListener("dragstart", start);
  return () => {
    element.removeEventListener("dragstart", start);
  };
}
