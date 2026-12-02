// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createContext, useContext, type ReactNode } from "react";

/**
 * Lets a settings panel that is kept mounted-but-hidden (so its drafts survive
 * tab switches) tell its owners to pause background work such as polling. The
 * default is visible, so owners behave normally anywhere else they are rendered.
 */
const PanelVisibilityContext = createContext(true);

export function PanelVisibilityProvider({
  visible,
  children,
}: {
  visible: boolean;
  children: ReactNode;
}) {
  return (
    <PanelVisibilityContext.Provider value={visible}>{children}</PanelVisibilityContext.Provider>
  );
}

export function usePanelVisible(): boolean {
  return useContext(PanelVisibilityContext);
}
