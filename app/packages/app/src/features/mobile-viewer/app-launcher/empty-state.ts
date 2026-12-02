/**
 * The launcher's below-grid note. It is a state message, not a footer: it exists only
 * while the grid has nothing to draw. "Projects appear here" is reserved for a host
 * that genuinely has no prepared project, so a filtered or deselected catalog can
 * never read as "nothing was prepared".
 */
export const LAUNCHER_EMPTY_STATE_TEST_ID = "mobile-app-launcher-empty-state";

export type LauncherEmptyState =
  | { kind: "none" }
  | { kind: "loading"; message: string }
  | { kind: "no-prepared-projects"; message: string }
  | { kind: "no-selected-projects"; message: string };

export function resolveLauncherEmptyState(input: {
  visibleAppCount: number;
  isInitialLoad: boolean;
  preferencesReady: boolean;
  preparedAppCount: number;
}): LauncherEmptyState {
  if (input.visibleAppCount > 0) return { kind: "none" };
  if (input.isInitialLoad || !input.preferencesReady) {
    return { kind: "loading", message: "Loading projects..." };
  }
  if (input.preparedAppCount > 0) {
    return {
      kind: "no-selected-projects",
      message: "No projects selected. Choose projects to add them to this launcher.",
    };
  }
  return {
    kind: "no-prepared-projects",
    message: "Projects appear here after a workspace has been prepared for mobile development.",
  };
}
