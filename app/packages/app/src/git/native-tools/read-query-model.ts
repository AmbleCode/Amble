import {
  GitToolsQuerySchema,
  type GitToolsQuery,
  type GitToolsHistoryPage,
} from "@getpaseo/protocol/git-tools";
export type GitRepositoryReadKind = "history" | "blame" | "compare";
export interface GitRepositoryReadDraft {
  ref: string;
  path: string;
  followRenames: boolean;
  startLine: string;
  count: string;
  base: string;
  head: string;
}
export const defaultGitReadDraft: GitRepositoryReadDraft = {
  ref: "",
  path: "",
  followRenames: false,
  startLine: "1",
  count: "100",
  base: "",
  head: "HEAD",
};
export function validateGitReadDraft(
  kind: GitRepositoryReadKind,
  draft: GitRepositoryReadDraft,
): { query: GitToolsQuery | null; error: string | null } {
  let input: unknown;
  if (kind === "history") {
    if (draft.followRenames && !draft.path)
      return { query: null, error: "Choose a file path before following renames." };
    input = {
      kind,
      ...(draft.ref ? { ref: draft.ref } : {}),
      ...(draft.path ? { path: draft.path } : {}),
      followRenames: draft.followRenames,
      limit: 50,
    };
  } else if (kind === "blame") {
    if (!/^[1-9][0-9]*$/u.test(draft.startLine) || !/^[1-9][0-9]*$/u.test(draft.count))
      return {
        query: null,
        error: "Enter a path and a whole-number line range of up to 200 lines.",
      };
    input = {
      kind,
      path: draft.path,
      ...(draft.ref ? { ref: draft.ref } : {}),
      startLine: Number(draft.startLine),
      count: Number(draft.count),
    };
  } else input = { kind, base: draft.base, head: draft.head, limit: 50 };
  const parsed = GitToolsQuerySchema.safeParse(input);
  if (parsed.success) return { query: parsed.data, error: null };
  if (kind === "blame")
    return { query: null, error: "Enter a path and a whole-number line range of up to 200 lines." };
  return {
    query: null,
    error:
      kind === "compare"
        ? "Enter two valid Git references."
        : "Enter a valid Git reference and repository-relative path.",
  };
}
export interface GitRepositoryCommit {
  sha: string;
  subject: string;
  authorName: string;
  authorDate: string | null;
  parents?: string[];
  isOnBase?: boolean;
  isOnRemote?: boolean;
  files?: { path: string; additions: number; deletions: number }[];
}
export function repositoryCommit(
  entry: GitToolsHistoryPage["entries"][number],
): GitRepositoryCommit {
  const date = new Date(entry.authoredAt * 1000);
  return {
    sha: entry.oid,
    subject: entry.subject,
    authorName: entry.authorName,
    authorDate: Number.isFinite(date.getTime()) ? date.toISOString() : null,
    parents: entry.parents,
    isOnBase: entry.isOnBase,
    isOnRemote: entry.isOnRemote,
  };
}
export function filterGitRepositoryCommits(
  commits: GitRepositoryCommit[],
  query: string,
  scope: "recent" | "ahead",
) {
  const needle = query.trim().toLocaleLowerCase();
  return commits.filter(
    (commit) =>
      (scope !== "ahead" || commit.isOnBase === false) &&
      (!needle ||
        `${commit.sha} ${commit.subject} ${commit.authorName}`
          .toLocaleLowerCase()
          .includes(needle)),
  );
}
export type GitRepositoryQuery = Extract<GitToolsQuery, { kind: GitRepositoryReadKind }>;
export function openGitReadForm(
  kind: GitRepositoryReadKind,
  initial: GitRepositoryReadDraft = defaultGitReadDraft,
) {
  const listeners = new Set<() => void>();
  let closed = false;
  let draft = { ...initial };
  let validation = validateGitReadDraft(kind, draft);
  let state = {
    kind,
    draft,
    error: validation.error,
    query: validation.query as GitRepositoryQuery | null,
    submitted: validation.query as GitRepositoryQuery | null,
    revision: 0,
  };
  function publish() {
    validation = validateGitReadDraft(state.kind, draft);
    state = {
      ...state,
      draft: { ...draft },
      error: validation.error,
      query: validation.query as GitRepositoryQuery | null,
    };
    for (const listener of listeners) listener();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setKind(next: GitRepositoryReadKind) {
      if (closed) return;
      state = { ...state, kind: next };
      publish();
    },
    setField<Key extends keyof GitRepositoryReadDraft>(
      key: Key,
      value: GitRepositoryReadDraft[Key],
    ) {
      if (closed) return;
      draft = { ...draft, [key]: value };
      publish();
    },
    submit(exact = draft) {
      if (closed) return null;
      draft = { ...exact };
      publish();
      if (!state.query) return null;
      state = { ...state, submitted: state.query, revision: state.revision + 1 };
      for (const listener of listeners) listener();
      return state.submitted;
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
export type GitReadForm = ReturnType<typeof openGitReadForm>;
