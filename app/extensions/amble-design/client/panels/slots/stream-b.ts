import { commentsPanel } from "../../comments/comments-panel";
import { reviewPanel } from "../../review/review-panel";
import { editPanel } from "../../edit/edit-panel";
import { tweaksPanel } from "../../tweaks/tweaks-panel";
import type { StudioPanel } from "../registry";

/**
 * Stream B (comment mode and tweaks) owns this file. List its side panels here;
 * client/panels/registry.ts already imports this array.
 */
export const streamBPanels: readonly StudioPanel[] = [
  reviewPanel,
  commentsPanel,
  editPanel,
  tweaksPanel,
];
