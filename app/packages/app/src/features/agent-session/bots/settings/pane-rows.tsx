import { createContext, useContext, type ReactNode } from "react";

import { SettingsDisclosurePlain } from "@/components/settings/settings-disclosure";

export { SettingsPlainRows as PaneRows } from "@/components/settings/plain-rows";

const PaneSurfaceContext = createContext(false);

/**
 * Marks content as sitting on the Bot settings pane background. Sections shared with the dock
 * (run frequency, check-ins) read it and drop their card chrome only here; the dock keeps its cards.
 * Disclosure rows under it draw as plain rows with a chevron.
 */
export function PaneSurfaceProvider({ children }: { children: ReactNode }) {
  return (
    <PaneSurfaceContext.Provider value>
      <SettingsDisclosurePlain>{children}</SettingsDisclosurePlain>
    </PaneSurfaceContext.Provider>
  );
}

export function useOnPaneSurface(): boolean {
  return useContext(PaneSurfaceContext);
}

/** The card style off the pane, the plain one on it. */
export function usePaneCardStyle<C, P>(card: C, plain: P): C | P {
  return useContext(PaneSurfaceContext) ? plain : card;
}
