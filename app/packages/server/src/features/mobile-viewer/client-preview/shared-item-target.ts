import type { PreviewTarget } from "./sessions.js";

/** Reserved target names for single shared items; they never name a workspace script. */
export const SHARED_ITEM_PREFIX = "amble-shared-item:";

export const sharedItemTargetName = (addonId: string, itemId: string): string =>
  `${SHARED_ITEM_PREFIX}${addonId}:${itemId}`;

export const isSharedItemTarget = (target: { scriptName: PreviewTarget["scriptName"] }): boolean =>
  target.scriptName.startsWith(SHARED_ITEM_PREFIX);
