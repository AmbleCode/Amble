import { expect, test } from "vitest";
import { SessionOutboundMessageSchema } from "@getpaseo/protocol/messages";
import { buildWorktreeSetupDetail } from "../../../server/worktree-bootstrap.js";
import { createEmptyWorktreeBootstrapReport } from "../worktree-bootstrap/index.js";

test("preparation diagnostics survive the existing setup wire without becoming command output", () => {
  const bootstrap = createEmptyWorktreeBootstrapReport();
  bootstrap.includeFile = { present: true, declaredEntries: 2 };
  bootstrap.entries = [
    { path: ".env", operation: "copy", status: "copied", kind: "file" },
    {
      path: "node_modules",
      operation: "share",
      status: "failed",
      reason: "link_failed",
      mode: "link",
    },
  ];
  bootstrap.counts = { copied: 1, linked: 0, skipped: 0, failed: 1 };
  const detail = buildWorktreeSetupDetail({
    worktree: { worktreePath: "/approved/worktree", branchName: "task", bootstrap },
    results: [],
  });
  const wire = SessionOutboundMessageSchema.parse({
    type: "workspace_setup_status_response",
    payload: {
      requestId: "preparation",
      workspaceId: "one",
      snapshot: {
        status: "completed",
        detail: { ...detail, setupRan: false },
        error: null,
      },
    },
  });
  expect(wire.type).toBe("workspace_setup_status_response");
  if (wire.type !== "workspace_setup_status_response") throw new Error("Unexpected setup response");
  expect(wire.payload.snapshot?.detail).toMatchObject({ commands: [], log: "", setupRan: false });
  expect(wire.payload.snapshot?.detail.preparationLog).toContain("link_failed");
  expect(wire.payload.snapshot?.detail.preparationLog).toContain("node_modules");
});

test("an unconfigured worktree keeps the old empty setup detail", () => {
  expect(
    buildWorktreeSetupDetail({
      worktree: { worktreePath: "/approved/worktree", branchName: "task" },
      results: [],
    }),
  ).toEqual({
    type: "worktree_setup",
    worktreePath: "/approved/worktree",
    branchName: "task",
    log: "",
    commands: [],
  });
});
