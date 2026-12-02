import { describe, expect, it } from "vitest";
import {
  GitToolsOperationSchema,
  GitToolsSubmodulesDetailsSchema,
} from "@getpaseo/protocol/git-tools";
import {
  gitSubmoduleCheckoutOperation,
  gitSubmoduleSelectionProblem,
  gitSubmoduleTargetOid,
  gitSubmoduleTargetProblem,
  selectGitSubmodule,
} from "./submodule-selection";

function observation() {
  return GitToolsSubmodulesDetailsSchema.parse({
    workspaceId: "parent-workspace",
    modulesToken: "opaque-parent-and-child-observation",
    coverage: "parent-recorded",
    totalCount: 1,
    rows: [
      {
        moduleId: "opaque-child",
        path: "modules/shared",
        name: "shared",
        recordedOid: "a".repeat(40),
        index: [{ stage: 0, mode: "160000", oid: "b".repeat(40) }],
        indexConflicted: false,
        checkout: "present",
        currentOid: "c".repeat(40),
        dirty: false,
        configuredBranch: null,
        updateMode: null,
      },
    ],
  });
}

describe("uncomposed submodule selection", () => {
  it("distinguishes the actual recorded and index commits in exact opaque confirmed operations", () => {
    const page = observation();
    for (const [target, oid] of [
      ["recorded", "a"],
      ["index", "b"],
    ] as const) {
      const selection = selectGitSubmodule("host/authority/parent", page, "opaque-child", target)!;
      expect(gitSubmoduleSelectionProblem("host/authority/parent", page, selection)).toBeNull();
      expect(GitToolsOperationSchema.parse(gitSubmoduleCheckoutOperation(selection))).toEqual({
        kind: "submoduleCheckout",
        moduleId: "opaque-child",
        modulesToken: "opaque-parent-and-child-observation",
        target,
        targetOid: oid.repeat(40),
        confirm: true,
      });
    }
    expect(
      selectGitSubmodule("host/authority/parent", page, "modules/shared", "recorded"),
    ).toBeNull();
  });

  it("does not invent an index gitlink from ordinary files, absent entries or unmerged stages", () => {
    const page = observation();
    const row = page.rows[0];
    for (const mode of ["100644", "100755", "120000"] as const) {
      row.index[0].mode = mode;
      expect(gitSubmoduleTargetOid(row, "index")).toBeNull();
      expect(selectGitSubmodule("source", page, row.moduleId, "index")).toBeNull();
      expect(selectGitSubmodule("source", page, row.moduleId, "recorded")).not.toBeNull();
    }
    row.index = [];
    expect(gitSubmoduleTargetProblem(row, "index")).toBe("target-unavailable");
    row.index = [
      { stage: 1, mode: "160000", oid: "d".repeat(40) },
      { stage: 2, mode: "160000", oid: "e".repeat(40) },
    ];
    row.indexConflicted = true;
    expect(GitToolsSubmodulesDetailsSchema.safeParse(page).success).toBe(true);
    expect(gitSubmoduleTargetProblem(row, "recorded")).toBe("index-conflicted");
    expect(selectGitSubmodule("source", page, row.moduleId, "recorded")).toBeNull();
  });

  it("keeps absent, unavailable, dirty and no-current-commit refusals distinct", () => {
    for (const checkout of ["absent", "unavailable"] as const) {
      const page = observation();
      Object.assign(page.rows[0], { checkout, dirty: null, currentOid: null });
      expect(GitToolsSubmodulesDetailsSchema.safeParse(page).success).toBe(true);
      expect(gitSubmoduleTargetProblem(page.rows[0], "recorded")).toBe(`checkout-${checkout}`);
      expect(selectGitSubmodule("source", page, "opaque-child", "recorded")).toBeNull();
    }
    const row = observation().rows[0];
    row.dirty = true;
    expect(gitSubmoduleTargetProblem(row, "recorded")).toBe("working-changes");
    row.dirty = false;
    row.currentOid = null;
    expect(gitSubmoduleTargetProblem(row, "recorded")).toBe("current-commit-unavailable");
  });

  it("allows the index-only immutable commit when the parent has no recorded gitlink", () => {
    const page = observation();
    page.rows[0].recordedOid = null;
    page.rows[0].index[0].oid = "f".repeat(64);
    expect(selectGitSubmodule("source", page, "opaque-child", "recorded")).toBeNull();
    const selected = selectGitSubmodule("source", page, "opaque-child", "index")!;
    expect(GitToolsOperationSchema.parse(gitSubmoduleCheckoutOperation(selected)).kind).toBe(
      "submoduleCheckout",
    );
    expect(selected.targetOid).toBe("f".repeat(64));
  });

  it("retains a deep copy of the reviewed index when the source observation changes in place", () => {
    const page = observation();
    const selected = selectGitSubmodule("source", page, "opaque-child", "index")!;
    page.rows[0].index[0].oid = "d".repeat(40);
    page.rows[0].path = "modules/replaced";
    expect(selected.row.index[0].oid).toBe("b".repeat(40));
    expect(selected.row.path).toBe("modules/shared");
    expect(gitSubmoduleCheckoutOperation(selected).targetOid).toBe("b".repeat(40));
    expect(gitSubmoduleSelectionProblem("source", page, selected)).toBe("stale-selection");
  });

  it("retires selection for replaced source, workspace, token, target or observed child facts", () => {
    const page = observation();
    const selected = selectGitSubmodule("host/authority", page, "opaque-child", "recorded")!;
    expect(gitSubmoduleSelectionProblem("other/authority", page, selected)).toBe("stale-selection");
    expect(gitSubmoduleSelectionProblem("host/authority", null, selected)).toBe("stale-selection");
    for (const changed of [
      Object.assign({}, page, { workspaceId: "other" }),
      Object.assign({}, page, { modulesToken: "new" }),
      Object.assign({}, page, { rows: [] }),
    ]) {
      expect(gitSubmoduleSelectionProblem("host/authority", changed, selected)).toBe(
        "stale-selection",
      );
    }
    for (const change of [
      { recordedOid: "e".repeat(40) },
      { currentOid: "d".repeat(40) },
      { dirty: true },
      { name: "another child" },
      { configuredBranch: "refs/heads/other" },
    ]) {
      const changed = observation();
      Object.assign(changed.rows[0], change);
      expect(gitSubmoduleSelectionProblem("host/authority", changed, selected)).toBe(
        "stale-selection",
      );
    }
    page.rows.push(Object.assign({}, page.rows[0], { path: "modules/another" }));
    expect(selectGitSubmodule("host/authority", page, "opaque-child", "recorded")).toBeNull();
    expect(gitSubmoduleSelectionProblem("host/authority", page, selected)).toBe("stale-selection");
  });
});
