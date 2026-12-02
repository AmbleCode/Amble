import { useMemo } from "react";
import { useSavedSharedApps } from "@/features/mobile-viewer/client-preview/shared-with-you";

export interface SharedAppsNavState {
  /** The apps saved on this device. 0 before the first read and when no bridge exists. */
  count: number;
  /**
   * Whether the Shared apps row has anything to open.
   *
   * A device with no saved app-only connections gets no row at all rather than a disabled one:
   * an invitation nobody can use yet is not a destination, and `/viewer`'s own empty state is the
   * place that asks for one. The first read and an absent bridge both read as "nothing saved".
   */
  available: boolean;
}

/**
 * The Shared apps row's visibility and count, read from the local saved list only.
 *
 * The sidebar is not the viewer: it must not probe a host or request host state to decide
 * whether to draw a row. `useSavedSharedApps` already reads the saved list locally through the
 * client-preview bridge and reports "unavailable" when this build has no bridge, so both
 * conditions collapse into the same zero count here.
 */
export function useSharedAppsNavState(): SharedAppsNavState {
  const { apps } = useSavedSharedApps();
  return useMemo(() => {
    const count = apps.length;
    return { count, available: count > 0 };
  }, [apps]);
}
