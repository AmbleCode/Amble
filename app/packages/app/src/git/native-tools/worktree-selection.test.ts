import { describe, expect, it } from "vitest";
import {
  GitToolsOperationSchema,
  GitToolsWorktreesDetailsSchema,
} from "@getpaseo/protocol/git-tools";
import {
  gitWorktreeLockOperation,
  gitWorktreeLockProblem,
  gitWorktreeSelectionProblem,
  selectGitWorktree,
} from "./worktree-selection";

function observation() {
  return GitToolsWorktreesDetailsSchema.parse({
    workspaceId: "source",
    coverage: "registered-and-admitted",
    omittedExternal: true,
    totalCount: 1,
    worktreesToken: "opaque-observation",
    rows: [
      {
        workspaceId: "registered-target",
        worktreeId: "opaque-target",
        name: "Retained task",
        kind: "linked",
        branch: "refs/heads/task",
        head: "a".repeat(40),
        managed: true,
        locked: false,
        prunable: false,
        missing: false,
        dirty: true,
      },
    ],
  });
}
describe("registered worktree selection", () => {
  it("pins the opaque target and observation without treating dirty work or external omission as a grant", () => {
    const page = observation();
    const selected = selectGitWorktree("host/source", page, "opaque-target")!;
    expect(selected.target.workspaceId).toBe("registered-target");
    expect(gitWorktreeSelectionProblem("host/source", page, selected)).toBeNull();
    expect(GitToolsOperationSchema.parse(gitWorktreeLockOperation(selected))).toEqual({
      kind: "worktreeLock",
      worktreeId: "opaque-target",
      worktreesToken: "opaque-observation",
    });
    expect(selectGitWorktree("host/source", page, "external-path")).toBeNull();
  });
  it("requires the same source, token, registered target and immutable facts after review", () => {
    const page = observation();
    const selected = selectGitWorktree("host/source", page, "opaque-target")!;
    expect(gitWorktreeSelectionProblem("other/source", page, selected)).not.toBeNull();
    expect(
      gitWorktreeSelectionProblem(
        "host/source",
        Object.assign({}, page, { worktreesToken: "new" }),
        selected,
      ),
    ).not.toBeNull();
    for (const change of [
      { head: "b".repeat(40) },
      { locked: true },
      { workspaceId: "replacement" },
      { missing: true },
      { dirty: false },
    ]) {
      const changed = observation();
      Object.assign(changed.rows[0], change);
      expect(gitWorktreeSelectionProblem("host/source", changed, selected)).not.toBeNull();
    }
    expect(
      gitWorktreeSelectionProblem("host/source", Object.assign({}, page, { rows: [] }), selected),
    ).not.toBeNull();
  });
  it("admits a registered linked target independently of Amble placement ownership", () => {
    const page = observation();
    page.rows[0].managed = false;
    const selected = selectGitWorktree("host/source", page, "opaque-target");
    expect(selected).not.toBeNull();
    expect(gitWorktreeSelectionProblem("host/source", page, selected!)).toBeNull();
    expect(gitWorktreeLockOperation(selected!).kind).toBe("worktreeLock");
  });
  it("explains ambiguous IDs and refuses unsupported or missing targets", () => {
    for (const change of [{ kind: "main" }, { prunable: true }, { missing: true }]) {
      const page = observation();
      Object.assign(page.rows[0], change);
      expect(selectGitWorktree("host/source", page, "opaque-target")).toBeNull();
    }
    const page = observation();
    page.rows.push(Object.assign({}, page.rows[0], { workspaceId: "another" }));
    expect(gitWorktreeLockProblem(page.rows[0], page.rows)).toContain("multiple registrations");
    expect(selectGitWorktree("host/source", page, "opaque-target")).toBeNull();
  });
  it("keeps Unlock explicitly confirmed and preserves selected facts against later input mutation", () => {
    const page = observation();
    page.rows[0].locked = true;
    const selected = selectGitWorktree("host/source", page, "opaque-target")!;
    page.rows[0].locked = false;
    expect(GitToolsOperationSchema.parse(gitWorktreeLockOperation(selected))).toEqual({
      kind: "worktreeUnlock",
      worktreeId: "opaque-target",
      worktreesToken: "opaque-observation",
      confirm: true,
    });
    expect(gitWorktreeSelectionProblem("host/source", page, selected)).not.toBeNull();
  });
});
