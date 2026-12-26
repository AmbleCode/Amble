// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  applySidebarProjectDrop,
  type ProjectDropEntry,
  type ProjectDropPlacement,
} from "@/components/sidebar/project-group-drop";
import { useProjectGroups } from "@/stores/project-groups-store";
import { useSidebarCollapsedSectionsStore } from "@/stores/sidebar-collapsed-sections-store";
import { useSidebarOrderStore } from "@/stores/sidebar-order-store";
import { hasVisibleOrderChanged, mergeWithRemainder } from "@/utils/sidebar-reorder";
import type { Fold, RowOrder, SectionOrder, SidebarSection } from "./types";

export function toggleSidebarFold(fold: Fold): void {
  const collapsed = useSidebarCollapsedSectionsStore.getState();
  switch (fold.kind) {
    case "pinned":
      collapsed.togglePinnedCollapsed();
      break;
    case "workspaces":
      collapsed.toggleWorkspacesCollapsed();
      break;
    case "project":
      collapsed.toggleProjectCollapsed(fold.viewKey);
      break;
    case "group":
      collapsed.toggleWorkspaceGroupCollapsed(fold.key);
      break;
  }
}

export function persistRowReorder(order: RowOrder, reorderedVisibleKeys: string[]): boolean {
  const orderStore = useSidebarOrderStore.getState();
  if (order.kind === "pins") {
    const currentOrder = orderStore.getPinnedWorkspaceOrder();
    if (!hasVisibleOrderChanged({ currentOrder, reorderedVisibleKeys })) return false;
    orderStore.setPinnedWorkspaceOrder(mergeWithRemainder({ currentOrder, reorderedVisibleKeys }));
    return true;
  }
  const currentOrder = orderStore.getWorkspaceOrder(order.viewKey);
  if (!hasVisibleOrderChanged({ currentOrder, reorderedVisibleKeys })) return false;
  orderStore.setWorkspaceOrder(
    order.viewKey,
    mergeWithRemainder({ currentOrder, reorderedVisibleKeys }),
  );
  return true;
}

export function persistSectionReorder(
  order: SectionOrder,
  reorderedVisibleKeys: string[],
): boolean {
  if (order.kind !== "projects") return false;
  const orderStore = useSidebarOrderStore.getState();
  const currentOrder = orderStore.getProjectOrder();
  if (!hasVisibleOrderChanged({ currentOrder, reorderedVisibleKeys })) return false;
  orderStore.setProjectOrder(mergeWithRemainder({ currentOrder, reorderedVisibleKeys }));
  return true;
}

function toDropEntry(section: SidebarSection): ProjectDropEntry[] {
  if (section.projectGroup) {
    const { group, memberKeys } = section.projectGroup;
    return [{ kind: "group", groupId: group.id, keys: memberKeys }];
  }
  return section.orderKey === null ? [] : [{ kind: "project", key: section.orderKey }];
}

/** A project drag either reorders the list or moves a project into or out of a folder. */
export function persistProjectDrop(input: {
  sections: readonly SidebarSection[];
  sourceId: string;
  targetId: string;
  placement: ProjectDropPlacement;
}): boolean {
  const orderStore = useSidebarOrderStore.getState();
  const result = applySidebarProjectDrop({
    entries: input.sections.flatMap(toDropEntry),
    groups: useProjectGroups.getState().groups,
    savedOrder: orderStore.getProjectOrder(),
    sourceId: input.sourceId,
    targetId: input.targetId,
    placement: input.placement,
  });
  if (!result) return false;
  useProjectGroups.setState({ groups: result.groups });
  orderStore.setProjectOrder(result.projectOrder);
  return true;
}
