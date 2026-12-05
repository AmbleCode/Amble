import { describe, expect, it } from "vitest";
import type {
  WorktreeRelationship,
  WorktreeRelationshipsSnapshot,
} from "@getpaseo/protocol/worktree-relationships";
import {
  buildCreationGraph,
  projectRelationships,
  relationshipSummaryText,
} from "./relationship-view";
import { fetchRelationships } from "./use-relationships";

const edge = (
  kind: WorktreeRelationship["kind"],
  from: string,
  to: string,
  symmetric = false,
): WorktreeRelationship => ({
  kind,
  fromWorkspaceId: from,
  toWorkspaceId: to,
  symmetric,
  origin: "user",
  createdAt: "now",
});
const snapshot = (relationships: WorktreeRelationship[]): WorktreeRelationshipsSnapshot => ({
  version: 1,
  projectId: "p",
  revision: "1",
  relationships,
  updatedAt: "now",
});

describe("relationship projection", () => {
  it("badges both ends and drops edges touching workspaces the board does not show", () => {
    const projected = projectRelationships(
      snapshot([
        edge("blocks", "a", "b"),
        edge("conflicts_with", "a", "b", true),
        edge("depends_on", "a", "hidden"),
      ]),
      new Set(["a", "b"]),
    );
    expect(projected.byWorkspace.get("a")?.map((badge) => badge.label)).toEqual([
      "Blocks",
      "Conflicts with",
    ]);
    expect(projected.byWorkspace.get("b")?.map((badge) => badge.label)).toEqual([
      "Blocked by",
      "Conflicts with",
    ]);
    expect(JSON.stringify([...projected.byWorkspace])).not.toContain("hidden");
    expect(projected.summary).toEqual({ total: 2, blocked: 1, conflicts: 1, dependencies: 1 });
    expect(relationshipSummaryText(projected.summary)).toBe(
      "2 relationships · 1 blocking · 1 conflict",
    );
  });

  it("is empty for a missing snapshot", () => {
    const projected = projectRelationships(null, new Set(["a"]));
    expect(projected.byWorkspace.size).toBe(0);
    expect(relationshipSummaryText(projected.summary)).toBeNull();
  });
});

describe("creation graph", () => {
  it("orders children under their parent and makes unseen parents roots", () => {
    const nodes = buildCreationGraph(
      [
        { id: "child", parentWorkspaceId: "root" },
        { id: "root" },
        { id: "orphan", parentWorkspaceId: "not-shown" },
        { id: "grandchild", parentWorkspaceId: "child" },
      ],
      (id) => id,
    );
    expect(nodes.map((node) => [node.id, node.depth])).toEqual([
      ["orphan", 0],
      ["root", 0],
      ["child", 1],
      ["grandchild", 2],
    ]);
  });

  it("breaks cycles and self parents instead of looping", () => {
    const nodes = buildCreationGraph(
      [
        { id: "a", parentWorkspaceId: "b" },
        { id: "b", parentWorkspaceId: "a" },
        { id: "c", parentWorkspaceId: "c" },
      ],
      (id) => id,
    );
    expect(nodes).toHaveLength(3);
    expect(nodes.every((node) => node.depth <= 1)).toBe(true);
  });
});

describe("relationship fetch degradation", () => {
  const ports = (overrides: Partial<Parameters<typeof fetchRelationships>[0] & object> = {}) => ({
    supports: () => true,
    newRequestId: () => "r1",
    request: async () => ({
      kind: "snapshot" as const,
      requestId: "r1",
      snapshot: snapshot([edge("blocks", "a", "b")]),
    }),
    ...overrides,
  });

  it("returns the snapshot when supported", async () => {
    expect((await fetchRelationships(ports(), "p"))?.relationships).toHaveLength(1);
  });

  it("returns null when unsupported, absent, throwing, errored or for another project", async () => {
    expect(await fetchRelationships(undefined, "p")).toBeNull();
    expect(await fetchRelationships(ports({ supports: () => false }), "p")).toBeNull();
    expect(
      await fetchRelationships(
        ports({
          request: async () => {
            throw new Error("offline");
          },
        }),
        "p",
      ),
    ).toBeNull();
    expect(
      await fetchRelationships(
        ports({
          request: async () => ({
            kind: "error" as const,
            requestId: "r1",
            code: "WORKTREE_RELATIONSHIPS_DENIED" as const,
            message: "no",
          }),
        }),
        "p",
      ),
    ).toBeNull();
    expect(await fetchRelationships(ports(), "other")).toBeNull();
  });
});
