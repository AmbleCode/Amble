// Modified by Amble: keep split geometry valid after a group gains or loses panes.
import type { SplitNode } from "@/stores/workspace-layout-store";

/**
 * Saved fractions are only meaningful for the child count they were recorded
 * with. A split or close changes the group's own sizes but leaves the saved
 * entry behind, so a stale array must not override the current layout: its
 * missing entries leave the trailing resize handle unable to move anything.
 */
export function resolveSplitGroupSizes(input: {
  storedSizes: number[] | undefined;
  declaredSizes: number[];
  count: number;
}): number[] {
  if (input.count <= 0) {
    return input.declaredSizes;
  }
  if (input.storedSizes && input.storedSizes.length === input.count) {
    return input.storedSizes;
  }
  if (input.declaredSizes.length === input.count) {
    return input.declaredSizes;
  }
  return Array.from({ length: input.count }, () => 1 / input.count);
}

/**
 * Drops one pane from the tree while keeping the remaining panes' proportions.
 * Replacing every group with equal shares would discard the layout the user
 * dragged, including for groups the removed pane never belonged to.
 */
export function removePaneFromSplitTree(node: SplitNode, paneId: string | null): SplitNode | null {
  if (!paneId) {
    return node;
  }
  if (node.kind === "pane") {
    return node.pane.id === paneId ? null : node;
  }

  const children: SplitNode[] = [];
  const sizes: number[] = [];
  node.group.children.forEach((child, index) => {
    const nextChild = removePaneFromSplitTree(child, paneId);
    if (!nextChild) {
      return;
    }
    children.push(nextChild);
    const size = node.group.sizes[index];
    sizes.push(typeof size === "number" && Number.isFinite(size) && size > 0 ? size : 0);
  });
  if (children.length === 0) {
    return null;
  }
  if (children.length === 1) {
    return children[0] ?? null;
  }

  const total = sizes.reduce((sum, size) => sum + size, 0);
  return {
    kind: "group",
    group: {
      ...node.group,
      children,
      sizes:
        total > 0 ? sizes.map((size) => size / total) : children.map(() => 1 / children.length),
    },
  };
}
