import type { SplitPane } from "@/stores/workspace-layout-store";

/**
 * The pane a corner Studio docks under when the user expands it. Docking splits
 * the ordinary side pane, so the Studio lands below Agent/Files in the right
 * column while code stays in its own pane. Without a visible side pane the
 * Studio splits below its own pane instead. Null means the Studio has no pane to
 * leave, so callers keep the existing reveal behavior.
 */
export function resolveStudioDockPaneId(input: {
  studioPaneId: string | null;
  sidePane: SplitPane | null;
}): string | null {
  if (!input.studioPaneId) {
    return null;
  }
  const sidePane = input.sidePane;
  if (sidePane && sidePane.hidden !== true && sidePane.id !== input.studioPaneId) {
    return sidePane.id;
  }
  return input.studioPaneId;
}
