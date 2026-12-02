import { describe, expect, it } from "vitest";
import { resolveWorkspaceShareTarget } from "./share-target";

const targets = [
  { workspaceId: "ws-1", scriptName: "web", title: "Storefront" },
  { workspaceId: "ws-9", scriptName: "web", title: "Admin" },
];

describe("resolveWorkspaceShareTarget", () => {
  it("resolves the unique exact workspace match", () => {
    expect(resolveWorkspaceShareTarget(targets, { workspaceId: "ws-1" })).toEqual(targets[0]);
  });

  it("denies a same-title target with a different workspace identity", () => {
    // "Storefront" is a label, not identity: a workspace named Storefront must not claim the
    // target that belongs to ws-1.
    expect(
      resolveWorkspaceShareTarget(targets, { workspaceId: "ws-storefront-worktree" }),
    ).toBeNull();
  });

  it("denies an ambiguous workspace with more than one prepared target", () => {
    const ambiguous = [
      { workspaceId: "ws-1", scriptName: "web", title: "Storefront" },
      { workspaceId: "ws-1", scriptName: "api", title: "Storefront" },
    ];
    expect(resolveWorkspaceShareTarget(ambiguous, { workspaceId: "ws-1" })).toBeNull();
  });

  it("denies an empty workspace id", () => {
    expect(resolveWorkspaceShareTarget(targets, { workspaceId: "   " })).toBeNull();
  });

  it("denies when there are no targets", () => {
    expect(resolveWorkspaceShareTarget([], { workspaceId: "ws-1" })).toBeNull();
  });
});

it("selects only the exact named build while preserving unresolved ambiguity", () => {
  const rows = [
    ...targets,
    { workspaceId: "ws-1", scriptName: "amble-local-publish:app", title: "Built app" },
  ];
  expect(resolveWorkspaceShareTarget(rows, { workspaceId: "ws-1" })).toBeNull();
  expect(
    resolveWorkspaceShareTarget(rows, {
      workspaceId: "ws-1",
      scriptName: "amble-local-publish:app",
    }),
  ).toEqual(rows[2]);
  expect(
    resolveWorkspaceShareTarget(rows, {
      workspaceId: "ws-9",
      scriptName: "amble-local-publish:app",
    }),
  ).toBeNull();
  expect(
    resolveWorkspaceShareTarget(rows, { workspaceId: "ws-1", scriptName: "removed" }),
  ).toBeNull();
});
