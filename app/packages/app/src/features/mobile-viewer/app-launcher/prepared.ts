import { useMemo } from "react";
import { useStoreWithEqualityFn } from "zustand/traditional";
import type { SidebarWorkspacePlacement } from "@/hooks/use-sidebar-workspaces-list";
import { useSessionStore } from "@/stores/session-store";
import { selectWorkspace, workspaceEqualityFns } from "@/stores/session-store-hooks/selectors";
import { filterPreparedWorkspacePlacements } from "./catalog";

export function usePreparedWorkspacePlacements(
  placements: readonly SidebarWorkspacePlacement[],
): SidebarWorkspacePlacement[] {
  const selector = useMemo(
    () => (state: Parameters<typeof selectWorkspace>[0]) =>
      filterPreparedWorkspacePlacements(placements, (serverId, workspaceId) =>
        selectWorkspace(state, serverId, workspaceId),
      ),
    [placements],
  );
  return useStoreWithEqualityFn(useSessionStore, selector, workspaceEqualityFns.deep);
}
