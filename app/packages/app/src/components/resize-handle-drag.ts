// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: allow the containing layout to supply its minimum pane size.
import { computeResizeHandleSizes } from "@/components/resize-handle-sizes";

interface StartResizeHandleDragInput {
  sizes: number[];
  index: number;
  minSize?: number;
  preview: (sizes: number[]) => void;
  commit: (sizes: number[]) => void;
}

export interface ResizeHandleDrag {
  move: (deltaRatio: number) => void;
  finish: () => void;
}

export function startResizeHandleDrag({
  sizes,
  index,
  minSize,
  preview,
  commit,
}: StartResizeHandleDragInput): ResizeHandleDrag {
  let pendingSizes: number[] | null = null;

  return {
    move(deltaRatio) {
      pendingSizes = computeResizeHandleSizes({ sizes, index, deltaRatio, minSize });
      preview(pendingSizes);
    },
    finish() {
      if (pendingSizes) {
        commit(pendingSizes);
        pendingSizes = null;
      }
    },
  };
}
