import { useEffect, useMemo } from "react";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { useSidebarViewStore } from "@/stores/sidebar-view-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import type { WorkspaceStructureProject } from "./workspace-structure";
import {
  chatProjectAliases,
  remapProjectKeys,
  remapProjectRecord,
  remapProjectGroups,
  watchProjectPreferenceAliases,
} from "./chat-project-preferences";

export function useChatProjectPreferences(projects: readonly WorkspaceStructureProject[]): void {
  const aliases = useMemo(() => chatProjectAliases(projects), [projects]);
  useEffect(() => {
    if (!aliases.size) return;
    const remap = (keys: string[]) => remapProjectKeys(keys, aliases);
    const stops = [
      watchProjectPreferenceAliases(useSidebarOrderStore, (state) => ({
        projectOrder: remap(state.projectOrder),
        pinnedProjectKeys: remap(state.pinnedProjectKeys),
        workspaceOrderByProject: remapProjectRecord(
          state.workspaceOrderByProject,
          aliases,
          (current, previous) => [...new Set([...current, ...previous])],
        ),
      })),
      watchProjectPreferenceAliases(useSidebarViewStore, (state) => ({
        projectFilters: remap(state.projectFilters),
        projectLabelGrouping:
          state.projectLabelGrouping && remapProjectRecord(state.projectLabelGrouping, aliases),
      })),
      watchProjectPreferenceAliases(useSidebarCollapsedSectionsStore, (state) => ({
        collapsedProjectKeys: new Set(remap([...state.collapsedProjectKeys])),
      })),
      watchProjectPreferenceAliases(useProjectGroups, (state) => ({
        groups: remapProjectGroups(state.groups, aliases),
      })),
    ];
    return () => stops.forEach((stop) => stop());
  }, [aliases]);
}
