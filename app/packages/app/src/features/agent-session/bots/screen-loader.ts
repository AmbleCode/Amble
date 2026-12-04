import type { ComponentType } from "react";

/**
 * Kept apart so the type-only import does not pull the Bots screen into the entry. The device's
 * layout choice is read alongside the chunk, so the screen opens straight into the right layout.
 */
export function loadBotsScreen(): Promise<ComponentType> {
  return Promise.all([
    import("./screen"),
    import("./next/switch").then((module) => module.loadBotsLayout()),
  ]).then(([module]) => module.DotsScreen);
}

/** The new Bots layout, in its own chunk: only a device that previews it downloads it. */
export function loadNextBotsScreen(): Promise<ComponentType> {
  return import("./next/entry").then((module) => module.NextBotsScreen);
}
