import { expect, it } from "vitest";
import type {
  GitToolsRefDetails,
  GitToolsRefsDetails,
  GitToolsReflogDetails,
} from "@getpaseo/protocol/git-tools";
import {
  currentGitRef,
  currentGitReflogEntry,
  isGitTrackingTarget,
  reviewGitTracking,
  selectGitRef,
  selectGitReflogEntry,
} from "./refs-selection";

const branch: GitToolsRefDetails = {
  ref: "refs/heads/topic",
  kind: "local",
  oid: "a".repeat(40),
  objectType: "commit",
  commitOid: "a".repeat(40),
  symbolicTarget: null,
  upstream: null,
  comparison: null,
  occupancy: { current: true, elsewhere: false },
  protection: { status: "unknown", source: null, revision: null },
};
const upstream: GitToolsRefDetails = {
  ...branch,
  ref: "refs/remotes/origin/main",
  kind: "remote",
  oid: "b".repeat(40),
  commitOid: "b".repeat(40),
  occupancy: { current: false, elsewhere: false },
};
function page(rows: GitToolsRefDetails[], refsToken = "observed-token"): GitToolsRefsDetails {
  return {
    workspaceId: "workspace",
    base: { ref: "HEAD", oid: branch.oid },
    coverage: "heads-remotes-tags",
    totalCount: 2,
    rows,
    refsToken,
  };
}
function selected(source: GitToolsRefsDetails, ref: string) {
  const result = selectGitRef("source", source, ref);
  if (!result) throw new Error("Fixture selection missing");
  return result;
}

it("keeps full namespace and ref object identity instead of treating a peeled tag as a branch", () => {
  const tag: GitToolsRefDetails = {
    ...branch,
    ref: "refs/tags/topic",
    kind: "tag",
    oid: "c".repeat(40),
    objectType: "tag",
    occupancy: { current: false, elsewhere: false },
  };
  const source = page([branch, tag]);
  const selection = selected(source, tag.ref);
  expect(selection.oid).toBe(tag.oid);
  expect(currentGitRef("source", source, selection)?.commitOid).toBe(branch.oid);
  expect(isGitTrackingTarget(tag)).toBe(false);
  expect(currentGitRef("source", page([branch]), selection)).toBeNull();
});

it("retires identical names on source, workspace, token or object replacement", () => {
  const source = page([branch]);
  const selection = selected(source, branch.ref);
  expect(currentGitRef("replacement-source", source, selection)).toBeNull();
  expect(currentGitRef("source", { ...source, workspaceId: "other" }, selection)).toBeNull();
  expect(currentGitRef("source", page([branch], "fresh-token"), selection)).toBeNull();
  expect(
    currentGitRef(
      "source",
      page([{ ...branch, oid: "d".repeat(40), commitOid: "d".repeat(40) }]),
      selection,
    ),
  ).toBeNull();
  expect(selectGitRef("source", page([branch, branch]), branch.ref)).toBeNull();
});

it("pins exact branch and upstream observations across pages without treating unknown protection as a grant", () => {
  const branchPage = page([branch]);
  const upstreamPage = page([upstream]);
  const result = reviewGitTracking({
    sourceKey: "source",
    branchPage,
    branch: selected(branchPage, branch.ref),
    upstreamPage,
    upstream: selected(upstreamPage, upstream.ref),
  });
  expect(result).toEqual({
    operation: {
      kind: "branchTrackingSet",
      branch: branch.ref,
      branchOid: branch.oid,
      upstream: upstream.ref,
      upstreamOid: upstream.oid,
      refsToken: branchPage.refsToken,
    },
    problem: null,
  });
  expect(branch.protection.status).toBe("unknown");
});

it("refuses to combine a retained branch choice with a fresher upstream observation", () => {
  const branchPage = page([branch]);
  const upstreamPage = page([upstream], "new-token");
  expect(
    reviewGitTracking({
      sourceKey: "source",
      branchPage,
      branch: selected(branchPage, branch.ref),
      upstreamPage,
      upstream: selected(upstreamPage, upstream.ref),
    }).problem,
  ).toBe("stale-selection");
});

it("rejects symbolic, noncommit and same-branch upstream choices", () => {
  const branchPage = page([branch]);
  for (const target of [
    branch,
    { ...upstream, symbolicTarget: "refs/remotes/origin/main" },
    { ...upstream, objectType: "blob" as const, commitOid: null },
  ]) {
    const upstreamPage = page([target]);
    expect(
      reviewGitTracking({
        sourceKey: "source",
        branchPage,
        branch: selected(branchPage, branch.ref),
        upstreamPage,
        upstream: selected(upstreamPage, target.ref),
      }).problem,
    ).toBe("invalid-upstream");
  }
});

it("clears an actually configured missing upstream but never invents one from no configuration", () => {
  const branchPage = page([branch]);
  expect(
    reviewGitTracking({
      sourceKey: "source",
      branchPage,
      branch: selected(branchPage, branch.ref),
      clear: true,
    }).problem,
  ).toBe("no-upstream");
  const missing = page([
    {
      ...branch,
      upstream: { ref: upstream.ref, status: "missing", oid: null, ahead: null, behind: null },
    },
  ]);
  expect(
    reviewGitTracking({
      sourceKey: "source",
      branchPage: missing,
      branch: selected(missing, branch.ref),
      clear: true,
    }),
  ).toEqual({
    operation: {
      kind: "branchTrackingClear",
      branch: branch.ref,
      branchOid: branch.oid,
      refsToken: missing.refsToken,
      confirm: true,
    },
    problem: null,
  });
});

it("fences reflog return identity when an insertion reuses the same displayed selector", () => {
  const original: GitToolsReflogDetails = {
    workspaceId: "workspace",
    ref: "HEAD",
    resolvedOid: branch.oid,
    entries: [
      { entryId: "entry-1", oid: branch.oid, selector: "HEAD@{0}", subject: null, createdAt: null },
    ],
    coverage: "bounded",
    totalObserved: 10000,
    reflogToken: "observed-log",
  };
  const selection = selectGitReflogEntry("source", original, "entry-1");
  if (!selection) throw new Error("Fixture entry missing");
  expect(currentGitReflogEntry("source", original, selection)).toEqual(original.entries[0]);
  const replacement = {
    ...original,
    entries: [{ ...original.entries[0], entryId: "entry-2", oid: upstream.oid }],
  };
  expect(currentGitReflogEntry("source", replacement, selection)).toBeNull();
  expect(currentGitReflogEntry("other-source", original, selection)).toBeNull();
  expect(
    currentGitReflogEntry("source", { ...original, reflogToken: "new-log" }, selection),
  ).toBeNull();
  expect(
    currentGitReflogEntry("source", { ...original, resolvedOid: upstream.oid }, selection),
  ).toBeNull();
});
