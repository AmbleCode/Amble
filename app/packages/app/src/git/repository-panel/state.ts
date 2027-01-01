import { z } from "zod";

export const REPOSITORY_SECTIONS = [
  "changes",
  "history",
  "worktrees",
  "pullRequest",
  "gitTools",
] as const;
export type RepositorySection = (typeof REPOSITORY_SECTIONS)[number];

export const repositoryStateSchema = z
  .object({
    // Accept retired destinations so decoding saved tabs preserves their other fields.
    section: z
      .enum(["branches", "dependencyAlerts", ...REPOSITORY_SECTIONS])
      .transform((section): RepositorySection => {
        if (section === "branches") return "history";
        return section === "dependencyAlerts" ? "changes" : section;
      })
      .default("changes"),
    historyQuery: z.string().default(""),
    changesQuery: z.string().default(""),
    historyScope: z.enum(["recent", "ahead", "graph"]).default("recent"),
    branchQuery: z.string().default(""),
    selectedCommitSha: z.string().nullable().default(null),
    gitToolsView: z.enum(["changes", "branches", "stashes", "more"]).default("branches"),
    gitToolsPath: z.string().nullable().default(null),
    gitToolsSide: z.enum(["working", "staged"]).default("working"),
    gitToolsReviewOpen: z.boolean().default(false),
    gitToolsStashOid: z.string().nullable().default(null),
    gitToolsStashSide: z.enum(["index", "working", "untracked"]).default("index"),
    gitToolsStashPath: z.string().nullable().default(null),
    gitToolsStashReviewOpen: z.boolean().default(false),
    gitToolsStashRecoveryOpen: z.boolean().default(false),
    historyReadView: z.enum(["history", "blame"]).default("history"),
    historyRef: z.string().default(""),
    historyPath: z.string().default(""),
    historyFollowRenames: z.boolean().default(false),
    historyBlameStart: z.string().default("1"),
    historyBlameCount: z.string().default("100"),
    historySelectedFile: z.string().nullable().default(null),
    historyParent: z.number().int().min(1).max(64).nullable().default(null),
    historyBlameCommit: z.string().nullable().default(null),
    historyBlamePath: z.string().nullable().default(null),
    historyBlameSelectedFile: z.string().nullable().default(null),
    historyBlameParent: z.number().int().min(1).max(64).nullable().default(null),
    historyBlameDetailScroll: z.number().nonnegative().default(0),
    historyBackToBlame: z.boolean().default(false),
    historyScroll: z.number().nonnegative().default(0),
    historyDetailScroll: z.number().nonnegative().default(0),
    gitToolsCompareBase: z.string().default(""),
    gitToolsCompareHead: z.string().default("HEAD"),
  })
  .transform((state) =>
    state.section === "gitTools" && state.gitToolsView === "changes"
      ? { ...state, section: "changes" as const, gitToolsView: "branches" as const }
      : state,
  );
export type RepositoryState = z.infer<typeof repositoryStateSchema>;
export const defaultRepositoryState = repositoryStateSchema.parse({});

export function filterRepositoryHistory<
  T extends {
    sha: string;
    subject: string;
    authorName: string;
    isOnBase: boolean;
  },
>(commits: T[], query: string, scope: RepositoryState["historyScope"]): T[] {
  const needle = query.trim().toLocaleLowerCase();
  return commits.filter(
    (commit) =>
      (scope !== "ahead" || !commit.isOnBase) &&
      (!needle ||
        `${commit.sha} ${commit.subject} ${commit.authorName}`
          .toLocaleLowerCase()
          .includes(needle)),
  );
}

export function isRepositoryWorkspace<
  T extends { projectId: string | null; status: string; archivingAt?: string | null },
>(workspace: T | null, projectId: string | null): workspace is T {
  return (
    workspace !== null &&
    // Workspaces without a project are unrelated to one another.
    projectId !== null &&
    workspace.projectId === projectId &&
    workspace.status !== "archived" &&
    !workspace.archivingAt
  );
}

/** A phone's Explorer hides the main pane behind it, but not a panel shown inside it. */
export function isCoveredByExplorer(input: {
  compact: boolean;
  explorerOpen: boolean;
  host: "main" | "explorer" | "sheet";
}): boolean {
  return input.compact && input.explorerOpen && input.host !== "explorer";
}
