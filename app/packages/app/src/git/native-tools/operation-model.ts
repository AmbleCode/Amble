import { GitToolsOperationSchema, type GitToolsOperation } from "@getpaseo/protocol/git-tools";

export type GitOperationKind = GitToolsOperation["kind"];
export interface OperationField {
  key: string;
  label: string;
  optional?: boolean;
  multiline?: boolean;
  options?: readonly string[];
}
export interface OperationDefinition {
  title: string;
  action: string;
  fields: readonly OperationField[];
  caution?: string;
}
const name = { key: "name", label: "Name" };
const ref = { key: "ref", label: "Commit or branch" };
const mainline = { key: "mainline", label: "Mainline parent (merge commits only)", optional: true };
const remoteFields = [name, { key: "url", label: "HTTPS or SSH URL" }];
export const OPERATION_FORMS: Partial<Record<GitOperationKind, OperationDefinition>> = {
  branchCreate: {
    title: "Create branch",
    action: "Create branch",
    fields: [name, { key: "startPoint", label: "Start from", optional: true }],
  },
  branchRename: {
    title: "Rename branch",
    action: "Rename branch",
    fields: [name, { key: "newName", label: "New name" }],
  },
  branchDelete: {
    title: "Delete branch",
    action: "Delete branch",
    fields: [name],
    caution:
      "Delete the local branch reference. Commits may become unreachable. The current branch and branches used by a worktree cannot be deleted.",
  },
  merge: {
    title: "Merge into current branch",
    action: "Merge",
    fields: [ref],
    caution:
      "The current branch receives the selected history. Commit or stash unfinished changes first. Conflicts may need your input.",
  },
  rebase: {
    title: "Rebase current branch",
    action: "Rebase",
    fields: [ref],
    caution:
      "Replay the current branch onto this reference. Commit identities change. Coordinate before rewriting shared work.",
  },
  cherryPick: {
    title: "Cherry-pick commit",
    action: "Cherry-pick",
    fields: [ref, mainline],
    caution:
      "Apply this commit as a new commit on the current branch. Conflicts may need your input.",
  },
  revert: {
    title: "Revert commit",
    action: "Revert",
    fields: [ref, mainline],
    caution:
      "Create a new commit that reverses the selected commit. For a merge commit, choose the parent whose history should remain.",
  },
  reset: {
    title: "Reset current branch",
    action: "Reset branch",
    fields: [ref, { key: "mode", label: "Reset mode", options: ["soft", "mixed", "hard"] }],
    caution:
      "Soft moves HEAD and keeps staged and working edits. Mixed also unstages edits. Hard replaces tracked staged and working files; those edits may be permanently lost.",
  },
  stashCreate: {
    title: "Stash changes",
    action: "Save stash",
    fields: [{ key: "message", label: "Description", optional: true }],
    caution:
      "Save tracked staged and working changes and remove them from this checkout. Untracked files remain unless Include untracked is selected.",
  },
  tagCreate: {
    title: "Create tag",
    action: "Create tag",
    fields: [
      name,
      { ...ref, optional: true },
      { key: "message", label: "Annotation", optional: true, multiline: true },
    ],
  },
  tagDelete: {
    title: "Delete tag",
    action: "Delete tag",
    fields: [name],
    caution: "Remove this local tag. Remote tags are unchanged.",
  },
  reflogRestore: {
    title: "Recover commit",
    action: "Create recovery branch",
    fields: [
      { key: "oid", label: "Commit SHA" },
      { key: "branch", label: "Recovery branch" },
    ],
    caution:
      "Create a branch at this reflog commit without resetting the current branch or working files.",
  },
  remoteAdd: { title: "Add remote", action: "Add remote", fields: remoteFields },
  remoteSet: { title: "Update remote URL", action: "Save URL", fields: remoteFields },
  remoteRemove: {
    title: "Remove remote",
    action: "Remove remote",
    fields: [name],
    caution:
      "Remove this remote configuration and its remote-tracking references. The remote repository is unchanged.",
  },
  fetch: {
    title: "Fetch remote",
    action: "Fetch",
    fields: [{ key: "remote", label: "Remote", optional: true }],
    caution:
      "Download remote history without merging. Leave Remote blank to use the host's default remote. Prune removes stale remote-tracking references.",
  },
};

export interface OperationFormState {
  kind: GitOperationKind;
  values: Record<string, string>;
  includeUntracked: boolean;
  force: boolean;
  prune: boolean;
  error: string | null;
  operation: GitToolsOperation | null;
  parentCount?: number;
}
function mainlineError(kind: GitOperationKind, parentCount: number | undefined, value: unknown) {
  if (kind !== "cherryPick" && kind !== "revert") return null;
  if (!parentCount || parentCount <= 1) return null;
  if (!value || typeof value !== "number" || value > parentCount)
    return "Choose one of this merge commit's actual parents.";
  return null;
}

function resolveForm(state: Omit<OperationFormState, "error" | "operation">): OperationFormState {
  const definition = OPERATION_FORMS[state.kind];
  const raw: Record<string, unknown> = { kind: state.kind };
  for (const field of definition?.fields ?? []) {
    const value = state.values[field.key] ?? "";
    if (!field.optional || value !== "")
      raw[field.key] =
        field.key === "mainline" && /^[1-9]\d*$/u.test(value) ? Number(value) : value;
  }
  if (state.kind === "stashCreate") raw.includeUntracked = state.includeUntracked;
  if (state.kind === "branchDelete") {
    raw.force = state.force;
    raw.confirm = true;
  }
  if (state.kind === "fetch") raw.prune = state.prune;
  if (["reset", "tagDelete", "remoteRemove"].includes(state.kind)) raw.confirm = true;
  const parsed = GitToolsOperationSchema.safeParse(raw);
  const replayError = mainlineError(state.kind, state.parentCount, raw.mainline);
  if (replayError) return { ...state, operation: null, error: replayError };
  return {
    ...state,
    operation: parsed.success ? parsed.data : null,
    error: parsed.success
      ? null
      : "Enter valid values for each required field. Names and references cannot contain spaces or Git special characters; remote URLs must use credential-free HTTPS or SSH.",
  };
}

/** One form instance per open; snapshot changes do not replace exact edits. */
export function openGitOperationForm(
  kind: GitOperationKind,
  seed: Record<string, string> = {},
  parentCount?: number,
) {
  let state = resolveForm({
    kind,
    values: { ...(kind === "reset" ? { mode: "mixed" } : {}), ...seed },
    includeUntracked: false,
    force: false,
    prune: false,
    parentCount,
  });
  const listeners = new Set<() => void>();
  let closed = false;
  function publish(next: Omit<OperationFormState, "error" | "operation">) {
    if (closed) return;
    state = resolveForm(next);
    for (const listener of listeners) listener();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setField(key: string, value: string) {
      let resolvedParents = state.parentCount;
      if (key === "ref") resolvedParents = value === seed.ref ? parentCount : undefined;
      publish({
        ...state,
        values: { ...state.values, [key]: value },
        parentCount: resolvedParents,
      });
    },
    setFlag(key: "includeUntracked" | "force" | "prune", value: boolean) {
      publish({ ...state, [key]: value });
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
