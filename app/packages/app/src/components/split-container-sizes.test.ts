import { describe, expect, it } from "vitest";
import { removePaneFromSplitTree, resolveSplitGroupSizes } from "./split-container-sizes";
import type { SplitNode } from "@/stores/workspace-layout-store";

function pane(id: string) {
  return { kind: "pane" as const, pane: { id, tabIds: [], focusedTabId: null } };
}

function group(id: string, sizes: number[], children: SplitNode[]): SplitNode {
  return { kind: "group", group: { id, direction: "horizontal", children, sizes } };
}

describe("resolveSplitGroupSizes", () => {
  it("uses saved fractions recorded for the current child count", () => {
    expect(
      resolveSplitGroupSizes({
        storedSizes: [0.6, 0.4],
        declaredSizes: [0.5, 0.5],
        count: 2,
      }),
    ).toEqual([0.6, 0.4]);
  });

  it("ignores a stale saved array after a group gains a pane", () => {
    expect(
      resolveSplitGroupSizes({
        storedSizes: [0.5, 0.5],
        declaredSizes: [0.35, 0.35, 0.3],
        count: 3,
      }),
    ).toEqual([0.35, 0.35, 0.3]);
  });

  it("falls back to an even split when the declared sizes also disagree", () => {
    expect(
      resolveSplitGroupSizes({
        storedSizes: [0.5, 0.5],
        declaredSizes: [],
        count: 3,
      }),
    ).toEqual([1 / 3, 1 / 3, 1 / 3]);
  });
});

describe("removePaneFromSplitTree", () => {
  it("keeps the surviving panes' proportions", () => {
    const root = group(
      "root",
      [0.55, 0.25, 0.2],
      [pane("main"), pane("preview"), pane("explorer")],
    );

    const pruned = removePaneFromSplitTree(root, "explorer");
    expect(pruned).toMatchObject({
      kind: "group",
      group: { id: "root", children: [pane("main"), pane("preview")] },
    });
    const sizes = pruned?.kind === "group" ? pruned.group.sizes : [];
    expect(sizes[0]).toBeCloseTo(0.55 / 0.8, 10);
    expect(sizes[1]).toBeCloseTo(0.25 / 0.8, 10);
  });

  it("collapses a group that loses its last other child", () => {
    const root = group("root", [0.78, 0.22], [pane("main"), pane("explorer")]);

    expect(removePaneFromSplitTree(root, "explorer")).toEqual(pane("main"));
  });

  it("keeps nested groups' proportions while pruning a pane below them", () => {
    const root = group(
      "root",
      [0.6, 0.4],
      [group("inner", [0.7, 0.3], [pane("main"), pane("explorer")]), pane("side")],
    );

    expect(removePaneFromSplitTree(root, "explorer")).toEqual(
      group("root", [0.6, 0.4], [pane("main"), pane("side")]),
    );
  });
});
