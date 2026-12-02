import { expect, it, vi } from "vitest";
import type { GitToolsRefDetails, GitToolsRefsDetails } from "@getpaseo/protocol/git-tools";
import { selectGitRef } from "./refs-selection";
import { openGitTrackingForm } from "./tracking-model";

const branch: GitToolsRefDetails = {
  ref: "refs/heads/topic+変更",
  kind: "local",
  oid: "a".repeat(40),
  objectType: "commit",
  commitOid: "a".repeat(40),
  symbolicTarget: null,
  upstream: {
    ref: "refs/remotes/gone/topic",
    status: "missing",
    oid: null,
    ahead: null,
    behind: null,
  },
  comparison: null,
  occupancy: { current: true, elsewhere: false },
  protection: { status: "unknown", source: null, revision: null },
};
const upstream: GitToolsRefDetails = Object.assign({}, branch, {
  ref: "refs/remotes/origin/main",
  kind: "remote" as const,
  oid: "b".repeat(40),
  commitOid: "b".repeat(40),
  upstream: null,
});
function page(rows: GitToolsRefDetails[], token = "observation"): GitToolsRefsDetails {
  return {
    workspaceId: "workspace",
    base: { ref: "HEAD", oid: branch.oid },
    coverage: "heads-remotes-tags",
    totalCount: 2,
    rows,
    refsToken: token,
  };
}
function form() {
  const initial = page([branch]);
  const selection = selectGitRef("source", initial, branch.ref);
  if (!selection) throw new Error("Fixture branch absent");
  return openGitTrackingForm("source", initial, selection);
}
it("retains exact upstream choice across pages and clear toggles while pinning both object identities", () => {
  const model = form();
  model.applyPage(page([upstream]));
  model.selectUpstream(upstream.ref);
  model.applyPage(page([branch]));
  expect(model.getState().operation).toEqual({
    kind: "branchTrackingSet",
    branch: branch.ref,
    branchOid: branch.oid,
    upstream: upstream.ref,
    upstreamOid: upstream.oid,
    refsToken: "observation",
  });
  model.setClear(true);
  expect(model.getState().operation).toEqual({
    kind: "branchTrackingClear",
    branch: branch.ref,
    branchOid: branch.oid,
    refsToken: "observation",
    confirm: true,
  });
  model.setClear(false);
  expect(model.getState().selectedRef).toBe(upstream.ref);
  expect(model.getState().operation?.kind).toBe("branchTrackingSet");
});
it("keeps authored selection visible but blocks it when observation or workspace changes", () => {
  const model = form();
  model.applyPage(page([upstream]));
  model.selectUpstream(upstream.ref);
  model.applyPage(page([upstream], "replacement"));
  expect(model.getState()).toMatchObject({
    selectedRef: upstream.ref,
    operation: null,
    problem: "stale-selection",
  });
  model.applyPage(Object.assign(page([upstream]), { workspaceId: "other" }));
  expect(model.getState().operation).toBeNull();
});
it("never submits an earlier valid choice after a missing selection and retires terminally", () => {
  const model = form();
  model.applyPage(page([upstream]));
  model.selectUpstream(upstream.ref);
  model.selectUpstream("refs/remotes/missing/main");
  expect(model.getState()).toMatchObject({
    selectedRef: null,
    operation: null,
    problem: "upstream-required",
  });
  const observe = vi.fn();
  model.subscribe(observe);
  model.close();
  model.subscribe(observe);
  model.selectUpstream(upstream.ref);
  model.setClear(true);
  expect(observe).not.toHaveBeenCalled();
  expect(model.getState().operation).toBeNull();
});
