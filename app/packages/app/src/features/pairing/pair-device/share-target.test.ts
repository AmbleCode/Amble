import { describe, expect, it } from "vitest";
import { hasShareableService, resolveWorkspaceShareTarget } from "./share-target";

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

it("a workspace whose only service the host marks as not an app has nothing to share", () => {
  expect(hasShareableService(undefined)).toBe(false);
  expect(hasShareableService([{ type: "script" }])).toBe(false);
  expect(hasShareableService([{ type: "service", previewApp: false }])).toBe(false);
  expect(hasShareableService([{ type: "service", previewApp: false }, { type: "service" }])).toBe(
    true,
  );
  // An older host sends no marker: the service stays shareable.
  expect(hasShareableService([{ type: "service" }])).toBe(true);
});
