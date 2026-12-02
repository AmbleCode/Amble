import {
  GitToolsOperationSchema,
  type GitToolsOperation,
  type GitToolsRepositorySettingRow,
  type GitToolsRepositorySettings,
} from "@getpaseo/protocol/git-tools";

export type RepositorySettingKey = GitToolsRepositorySettingRow["key"];
export type RepositorySettingOperation = Extract<
  GitToolsOperation,
  { kind: "repositorySettingSet" }
>;
export interface RepositorySettingSelection {
  sourceKey: string;
  page: GitToolsRepositorySettings;
  row: GitToolsRepositorySettingRow;
}
export interface RepositorySettingDraft {
  value: string;
  remove: boolean;
}
export type RepositorySettingProblem =
  | "stale"
  | "expired"
  | "unavailable"
  | "worktree-unavailable"
  | "invalid"
  | "unchanged";

export function selectRepositorySetting(
  sourceKey: string,
  workspaceId: string,
  page: GitToolsRepositorySettings,
  key: RepositorySettingKey,
): RepositorySettingSelection | null {
  const rows = page.rows.filter((row) => row.key === key);
  if (page.workspaceId !== workspaceId || page.scope !== "repository-local" || rows.length !== 1)
    return null;
  return { sourceKey, page, row: rows[0] };
}

export function repositorySettingDraft(row: GitToolsRepositorySettingRow): RepositorySettingDraft {
  return { value: row.local.status === "value" ? row.local.value : "", remove: false };
}

export function repositorySettingProblem(
  sourceKey: string,
  page: GitToolsRepositorySettings | null,
  selection: RepositorySettingSelection,
  now = Date.now(),
): RepositorySettingProblem | null {
  if (
    sourceKey !== selection.sourceKey ||
    !page ||
    page !== selection.page ||
    !page.rows.includes(selection.row)
  )
    return "stale";
  const expiry = Date.parse(page.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) return "expired";
  if (page.worktreeStatus === "unavailable") return "worktree-unavailable";
  if (selection.row.local.status === "unavailable") return "unavailable";
  return null;
}

export function reviewRepositorySetting(
  sourceKey: string,
  page: GitToolsRepositorySettings | null,
  selection: RepositorySettingSelection,
  draft: RepositorySettingDraft,
  now = Date.now(),
):
  | { operation: RepositorySettingOperation; problem: null }
  | { operation: null; problem: RepositorySettingProblem } {
  const problem = repositorySettingProblem(sourceKey, page, selection, now);
  if (problem) return { operation: null, problem };
  const parsed = GitToolsOperationSchema.safeParse({
    kind: "repositorySettingSet",
    key: selection.row.key,
    value: draft.remove ? null : draft.value,
    settingsToken: selection.page.settingsToken,
  });
  if (!parsed.success || parsed.data.kind !== "repositorySettingSet")
    return { operation: null, problem: "invalid" };
  const current = selection.row.local;
  if (
    (draft.remove && current.status === "unset") ||
    (!draft.remove && current.status === "value" && current.value === draft.value)
  )
    return { operation: null, problem: "unchanged" };
  return { operation: parsed.data, problem: null };
}
