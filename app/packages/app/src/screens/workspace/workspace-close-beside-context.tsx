import { createContext, useContext } from "react";

/**
 * Amble: the close action of an Open beside pane, for controls drawn below the workspace
 * screen that do not receive its props, such as the focus-mode tab row. Null outside a beside
 * pane, so nothing renders for an ordinary workspace.
 */
const WorkspaceCloseBesideContext = createContext<(() => void) | null>(null);

export const WorkspaceCloseBesideProvider = WorkspaceCloseBesideContext.Provider;

export function useWorkspaceCloseBeside(): (() => void) | null {
  return useContext(WorkspaceCloseBesideContext);
}
