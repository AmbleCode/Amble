import { useMemo } from "react";
import { useSavedSharedApps } from "@/features/mobile-viewer/client-preview/shared-with-you";

export interface SharedAppsNavState {
  /** The apps saved on this device. 0 before the first read and when no bridge exists. */
  count: number;
}

/**
 * The Shared row's count of saved apps, read from the local saved list only. The row itself is
 * always there: `/viewer` also holds the saved shared chats and the way to join one.
 *
 * The sidebar is not the viewer: it must not probe a host or request host state.
 */
export function useSharedAppsNavState(): SharedAppsNavState {
  const { apps } = useSavedSharedApps();
  return useMemo(() => ({ count: apps.length }), [apps]);
}
