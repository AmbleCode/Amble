import type {
  GitToolsOperation,
  GitToolsSubmoduleDetails,
  GitToolsSubmodulesDetails,
} from "@getpaseo/protocol/git-tools";

type CheckoutOperation = Extract<GitToolsOperation, { kind: "submoduleCheckout" }>;
export type GitSubmoduleTarget = CheckoutOperation["target"];
type ReviewedRow = Readonly<Omit<GitToolsSubmoduleDetails, "index">> & {
  readonly index: readonly Readonly<GitToolsSubmoduleDetails["index"][number]>[];
};

/** Uncomposed review intent. A selection grants no path or execution authority. */
export interface GitSubmoduleSelection {
  readonly sourceKey: string;
  readonly workspaceId: string;
  readonly modulesToken: string;
  readonly target: GitSubmoduleTarget;
  readonly targetOid: string;
  readonly row: ReviewedRow;
}

export type GitSubmoduleSelectionProblem =
  | "index-conflicted"
  | "checkout-absent"
  | "checkout-unavailable"
  | "working-changes"
  | "current-commit-unavailable"
  | "target-unavailable"
  | "stale-selection";

export function gitSubmoduleTargetOid(row: ReviewedRow, target: GitSubmoduleTarget): string | null {
  if (target === "recorded") return row.recordedOid;
  const entry = row.index[0];
  return row.index.length === 1 && entry?.stage === 0 && entry.mode === "160000" ? entry.oid : null;
}

export function gitSubmoduleTargetProblem(
  row: ReviewedRow,
  target: GitSubmoduleTarget,
): GitSubmoduleSelectionProblem | null {
  if (row.indexConflicted) return "index-conflicted";
  if (row.checkout === "absent") return "checkout-absent";
  if (row.checkout !== "present") return "checkout-unavailable";
  if (row.dirty !== false) return "working-changes";
  if (!row.currentOid) return "current-commit-unavailable";
  if (!gitSubmoduleTargetOid(row, target)) return "target-unavailable";
  return null;
}

function reviewedRow(row: GitToolsSubmoduleDetails): ReviewedRow {
  return Object.assign({}, row, {
    index: row.index.map((entry) => ({ stage: entry.stage, mode: entry.mode, oid: entry.oid })),
  });
}

export function selectGitSubmodule(
  sourceKey: string,
  page: GitToolsSubmodulesDetails,
  moduleId: string,
  target: GitSubmoduleTarget,
): GitSubmoduleSelection | null {
  const rows = page.rows.filter((row) => row.moduleId === moduleId);
  if (rows.length !== 1 || gitSubmoduleTargetProblem(rows[0], target)) return null;
  const targetOid = gitSubmoduleTargetOid(rows[0], target);
  if (!targetOid) return null;
  return {
    sourceKey,
    workspaceId: page.workspaceId,
    modulesToken: page.modulesToken,
    target,
    targetOid,
    row: reviewedRow(rows[0]),
  };
}

const rowFields = [
  "moduleId",
  "path",
  "name",
  "recordedOid",
  "indexConflicted",
  "checkout",
  "currentOid",
  "dirty",
  "configuredBranch",
  "updateMode",
] as const;

function sameObservedRow(before: ReviewedRow, after: ReviewedRow) {
  return (
    rowFields.every((field) => before[field] === after[field]) &&
    before.index.length === after.index.length &&
    before.index.every((entry, index) => {
      const current = after.index[index];
      return (
        current?.stage === entry.stage && current.mode === entry.mode && current.oid === entry.oid
      );
    })
  );
}

export function gitSubmoduleSelectionProblem(
  sourceKey: string,
  page: GitToolsSubmodulesDetails | null,
  selection: GitSubmoduleSelection,
): GitSubmoduleSelectionProblem | null {
  if (
    !page ||
    sourceKey !== selection.sourceKey ||
    page.workspaceId !== selection.workspaceId ||
    page.modulesToken !== selection.modulesToken
  )
    return "stale-selection";
  const rows = page.rows.filter((row) => row.moduleId === selection.row.moduleId);
  if (rows.length !== 1 || !sameObservedRow(selection.row, rows[0])) return "stale-selection";
  if (gitSubmoduleTargetOid(rows[0], selection.target) !== selection.targetOid)
    return "stale-selection";
  return gitSubmoduleTargetProblem(rows[0], selection.target);
}

/** The existing model must supply its current reviewed parent HEAD/state guards. */
export function gitSubmoduleCheckoutOperation(selection: GitSubmoduleSelection): CheckoutOperation {
  return {
    kind: "submoduleCheckout",
    moduleId: selection.row.moduleId,
    modulesToken: selection.modulesToken,
    target: selection.target,
    targetOid: selection.targetOid,
    confirm: true,
  };
}
