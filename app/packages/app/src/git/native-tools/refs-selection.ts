import type {
  GitToolsOperation,
  GitToolsRefDetails,
  GitToolsRefsDetails,
  GitToolsReflogDetails,
} from "@getpaseo/protocol/git-tools";

/** Reviewed identities, not permission. The scoped read/execute owners still admit every call. */
export interface GitRefSelection {
  sourceKey: string;
  workspaceId: string;
  refsToken: string;
  ref: string;
  oid: string;
}

export function selectGitRef(sourceKey: string, page: GitToolsRefsDetails, ref: string) {
  const matches = page.rows.filter((row) => row.ref === ref);
  if (matches.length !== 1) return null;
  return {
    sourceKey,
    workspaceId: page.workspaceId,
    refsToken: page.refsToken,
    ref,
    oid: matches[0].oid,
  } satisfies GitRefSelection;
}

export function currentGitRef(
  sourceKey: string,
  page: GitToolsRefsDetails,
  selection: GitRefSelection,
) {
  if (
    selection.sourceKey !== sourceKey ||
    selection.workspaceId !== page.workspaceId ||
    selection.refsToken !== page.refsToken
  )
    return null;
  const matches = page.rows.filter((row) => row.ref === selection.ref && row.oid === selection.oid);
  return matches.length === 1 ? matches[0] : null;
}

export function isGitTrackingTarget(row: GitToolsRefDetails) {
  return (
    row.kind !== "tag" &&
    row.symbolicTarget === null &&
    row.objectType === "commit" &&
    row.commitOid === row.oid
  );
}

type TrackingOperation = Extract<
  GitToolsOperation,
  { kind: "branchTrackingSet" | "branchTrackingClear" }
>;
export type GitTrackingProblem =
  | "stale-selection"
  | "local-branch-required"
  | "upstream-required"
  | "invalid-upstream"
  | "no-upstream";
export type GitTrackingReview =
  | { operation: TrackingOperation; problem: null }
  | { operation: null; problem: GitTrackingProblem };

export function reviewGitTracking({
  sourceKey,
  branchPage,
  branch,
  upstreamPage,
  upstream,
  clear = false,
}: {
  sourceKey: string;
  branchPage: GitToolsRefsDetails;
  branch: GitRefSelection;
  upstreamPage?: GitToolsRefsDetails;
  upstream?: GitRefSelection;
  clear?: boolean;
}): GitTrackingReview {
  const selected = currentGitRef(sourceKey, branchPage, branch);
  if (!selected) return { operation: null, problem: "stale-selection" };
  if (selected.kind !== "local" || !isGitTrackingTarget(selected))
    return { operation: null, problem: "local-branch-required" };
  if (clear) {
    if (!selected.upstream) return { operation: null, problem: "no-upstream" };
    return {
      operation: {
        kind: "branchTrackingClear",
        branch: selected.ref,
        branchOid: selected.oid,
        refsToken: branch.refsToken,
        confirm: true,
      },
      problem: null,
    };
  }
  if (!upstream || !upstreamPage) return { operation: null, problem: "upstream-required" };
  // A paged picker may retain a branch from another page, but only from the same observation.
  if (upstream.refsToken !== branch.refsToken || upstream.workspaceId !== branch.workspaceId)
    return { operation: null, problem: "stale-selection" };
  const target = currentGitRef(sourceKey, upstreamPage, upstream);
  if (!target) return { operation: null, problem: "stale-selection" };
  if (!isGitTrackingTarget(target) || target.ref === selected.ref)
    return { operation: null, problem: "invalid-upstream" };
  return {
    operation: {
      kind: "branchTrackingSet",
      branch: selected.ref,
      branchOid: selected.oid,
      upstream: target.ref,
      upstreamOid: target.oid,
      refsToken: branch.refsToken,
    },
    problem: null,
  };
}

export interface GitReflogSelection {
  sourceKey: string;
  workspaceId: string;
  ref: string;
  resolvedOid: string | null;
  reflogToken: string;
  entryId: string;
  oid: string;
}

export function selectGitReflogEntry(
  sourceKey: string,
  page: GitToolsReflogDetails,
  entryId: string,
) {
  const matches = page.entries.filter((entry) => entry.entryId === entryId);
  if (matches.length !== 1) return null;
  return {
    sourceKey,
    workspaceId: page.workspaceId,
    ref: page.ref,
    resolvedOid: page.resolvedOid,
    reflogToken: page.reflogToken,
    entryId,
    oid: matches[0].oid,
  } satisfies GitReflogSelection;
}

export function currentGitReflogEntry(
  sourceKey: string,
  page: GitToolsReflogDetails,
  selection: GitReflogSelection,
) {
  if (
    sourceKey !== selection.sourceKey ||
    page.workspaceId !== selection.workspaceId ||
    page.ref !== selection.ref ||
    page.resolvedOid !== selection.resolvedOid ||
    page.reflogToken !== selection.reflogToken
  )
    return null;
  const matches = page.entries.filter(
    (entry) => entry.entryId === selection.entryId && entry.oid === selection.oid,
  );
  return matches.length === 1 ? matches[0] : null;
}
