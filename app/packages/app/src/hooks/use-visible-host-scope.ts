// Modified by Amble: one definition of which computers a project surface may show.
import { useMemo } from "react";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostRegistryLoaded, useHosts } from "@/runtime/host-runtime";
import { useMobileHostSelection } from "@/stores/mobile-host-selection-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import type { HostProfile } from "@/types/host-connection";

export interface VisibleHostScope {
  /** The computers whose projects this surface may show, in registered order. */
  hosts: HostProfile[];
  serverIds: string[];
  /** The stored allowlist as applied. Empty means every computer. */
  hostFilters: readonly string[];
}

export interface VisibleHostScopeOptions {
  /** An explicit allowlist, for a surface that narrows the scope itself. */
  hostFilters?: readonly string[];
}

/**
 * The computers the sidebar's project list actually renders, read as one answer so no
 * other project surface can disagree with it.
 *
 * The Computers display preference is the user's standing "which of my machines am I
 * working in" choice, so every surface that offers a project to start work in — the
 * sidebar, the new-workspace picker — reads it here. An empty filter means every host,
 * and so does one whose computers have all left the registry: a filter goes inert rather
 * than emptying a list. The compact layout follows the phone's own computer selector.
 */
export function useVisibleHostScope(options: VisibleHostScopeOptions = {}): VisibleHostScope {
  const allHosts = useHosts();
  const hostRegistryLoaded = useHostRegistryLoaded();
  const allServerIds = useMemo(() => allHosts.map((host) => host.serverId), [allHosts]);
  const storeHostFilters = useSidebarViewStore((state) => state.hostFilters);
  const mobileServerIds = useMobileHostSelection((state) => state.serverIds);
  const isCompact = useIsCompactFormFactor();

  const hostFilters = useMemo(
    () =>
      options.hostFilters ??
      (isCompact && mobileServerIds.length > 0 ? [...mobileServerIds] : storeHostFilters),
    [isCompact, mobileServerIds, options.hostFilters, storeHostFilters],
  );

  const serverIds = useMemo(() => {
    if (hostFilters.length === 0) {
      return allServerIds;
    }
    const selected = new Set(hostFilters);
    const matched = allServerIds.filter((serverId) => selected.has(serverId));
    // Registry has settled but none of the pinned hosts still exist — fall back to every
    // host rather than leaving the surface empty.
    if (hostRegistryLoaded && matched.length === 0) {
      return allServerIds;
    }
    return matched;
  }, [allServerIds, hostFilters, hostRegistryLoaded]);

  const hosts = useMemo(() => {
    if (serverIds.length === 0) return allHosts;
    const visible = new Set(serverIds);
    const filtered = allHosts.filter((host) => visible.has(host.serverId));
    // Preserve the registered array when nothing is filtered, so a consumer memoizing on
    // the host list does not rebuild on every render.
    return filtered.length === allHosts.length ? allHosts : filtered;
  }, [allHosts, serverIds]);

  return useMemo(() => ({ hosts, serverIds, hostFilters }), [hostFilters, hosts, serverIds]);
}
