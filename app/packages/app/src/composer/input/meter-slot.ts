/**
 * Placement of the compact context/usage indicator, an absolutely positioned slot inside the
 * composer capsule. The slot is either anchored to the toolbar row (when the row has room) or
 * floats beside the first line of text.
 *
 * Both horizontal insets are stated so resizing cannot retain a previous anchor.
 * The floating strip right-aligns its target. Web retains the capsule-edge placement. Native measures a
 * separate, unpadded overlay and ends the strip at the toolbar's right edge, aligning the
 * 44pt meter with the Send/Stop column. Converting capsule coordinates to that overlay's
 * measured origin avoids depending on Yoga's absolute sizing inside a padded parent.
 * A wider pill (a Free count) still grows leftward instead of past the border.
 */
export interface CompactMeterSlotInput {
  usageInRow: boolean;
  /** Layout of the toolbar, the right control group and the in-row anchor, as measured. */
  toolbarLayout: { x: number; y: number };
  rightGroupLayout: { x: number; y: number };
  indicatorAnchor: { x: number; y: number };
  textSurfaceY: number;
  /** Space above the first line of text that the slot keeps clear. */
  topInset: number;
  /** Native overlay's actual frame in the capsule's coordinate space. */
  overlayLayout?: { x: number; y: number; width: number };
  /** Right edge of the toolbar's Send/Stop column, in capsule coordinates. */
  floatingRightEdge?: number;
}

export interface CompactMeterSlotPlacement {
  left: number;
  right: number | "auto";
  top: number;
  /** Floating only: the strip must not swallow taps meant for the text beneath it. */
  floating: boolean;
}

export function resolveCompactMeterSlotPlacement(
  input: CompactMeterSlotInput,
): CompactMeterSlotPlacement {
  const origin = input.overlayLayout ?? { x: 0, y: 0, width: 0 };
  if (input.usageInRow) {
    return {
      left: input.toolbarLayout.x + input.rightGroupLayout.x + input.indicatorAnchor.x - origin.x,
      right: "auto",
      top: input.toolbarLayout.y + input.rightGroupLayout.y + input.indicatorAnchor.y - origin.y,
      floating: false,
    };
  }
  return {
    left: 0,
    right:
      input.overlayLayout && input.floatingRightEdge !== undefined
        ? Math.max(0, origin.width - (input.floatingRightEdge - origin.x))
        : 0,
    top: input.textSurfaceY + input.topInset - origin.y,
    floating: true,
  };
}
