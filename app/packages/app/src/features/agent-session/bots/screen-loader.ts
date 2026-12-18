import type { ComponentType } from "react";

/** Kept apart so the type-only import does not pull the Bots screen into the entry. */
export function loadBotsScreen(): Promise<ComponentType> {
  return import("./screen").then((module) => module.DotsScreen);
}
