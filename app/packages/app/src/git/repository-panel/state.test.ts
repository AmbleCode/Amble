import { describe, expect, it } from "vitest";
import { WorkspaceTabStorageSchema } from "@/stores/workspace-layout-storage";
import {
  defaultRepositoryState,
  filterRepositoryHistory,
  isCoveredByExplorer,
  isRepositoryWorkspace,
  repositoryStateSchema,
} from "./state";

describe("repository panel state", () => {
  it("retains immutable stash review and recovery intent without changing old saved defaults", () => {
    const state = repositoryStateSchema.parse({
      gitToolsStashOid: "a".repeat(40),
      gitToolsStashSide: "working",
      gitToolsStashPath: "selected.txt",
      gitToolsStashReviewOpen: true,
      gitToolsStashRecoveryOpen: true,
    });
    expect(repositoryStateSchema.parse(state)).toEqual(state);
    expect(state.gitToolsStashOid).toBe("a".repeat(40));
    expect(state.gitToolsStashPath).toBe("selected.txt");
    expect(state.gitToolsStashSide).toBe("working");
    expect(state.gitToolsStashRecoveryOpen).toBe(true);
    expect(repositoryStateSchema.parse({ section: "branches" }).section).toBe("history");
    expect(repositoryStateSchema.parse({ section: "dependencyAlerts" }).section).toBe("changes");
    expect(defaultRepositoryState.gitToolsStashOid).toBeNull();
    expect(defaultRepositoryState.gitToolsStashReviewOpen).toBe(false);
  });

  it("round-trips selection and search without adding Explorer content", () => {
    const state = {
      ...defaultRepositoryState,
      section: "worktrees",
      branchQuery: "feature/",
      historyQuery: "fix",
      changesQuery: "src/auth",
    };
    const stored = WorkspaceTabStorageSchema.parse({
      tabId: "repository",
      target: { kind: "repository" },
      createdAt: 1,
      state,
    });
    expect(repositoryStateSchema.parse(stored.state)).toEqual(state);
    expect(repositoryStateSchema.safeParse({ section: "invalid" }).success).toBe(false);
  });
  it("migrates a saved Branches destination to History without resetting saved work", () => {
    const saved = {
      section: "branches",
      historyQuery: "unfinished search",
      historyScope: "ahead",
      branchQuery: "feature/unfinished",
      selectedCommitSha: "abc123",
    };
    expect(repositoryStateSchema.parse(saved)).toEqual({
      ...defaultRepositoryState,
      ...saved,
      section: "history",
    });
  });
  it("starts with Changes and preserves existing saved destinations", () => {
    expect(defaultRepositoryState.section).toBe("changes");
    expect(repositoryStateSchema.parse({ section: "history" }).section).toBe("history");
    expect(repositoryStateSchema.safeParse({ section: "files" }).success).toBe(false);
    expect(repositoryStateSchema.safeParse({ section: "changes" }).success).toBe(true);
  });
  it("retains native review selection independently of advanced tools", () => {
    const parsed = repositoryStateSchema.parse({
      section: "gitTools",
      gitToolsView: "stashes",
      gitToolsPath: "a.ts",
      gitToolsSide: "staged",
      gitToolsReviewOpen: true,
    });
    expect(parsed.gitToolsView).toBe("stashes");
    expect(parsed.gitToolsPath).toBe("a.ts");
    expect(parsed.gitToolsSide).toBe("staged");
    expect(parsed.gitToolsReviewOpen).toBe(true);
    expect(defaultRepositoryState.gitToolsView).toBe("branches");
    expect(
      repositoryStateSchema.parse({ gitToolsPath: "a.ts", gitToolsSide: "staged" })
        .gitToolsReviewOpen,
    ).toBe(false);
  });
  it("moves an existing Git tools Changes selection to the main Changes destination", () => {
    const saved = repositoryStateSchema.parse({
      section: "gitTools",
      gitToolsView: "changes",
      gitToolsPath: "draft.ts",
      gitToolsSide: "staged",
      gitToolsReviewOpen: true,
      historyQuery: "saved query",
    });
    expect(saved.section).toBe("changes");
    expect(saved.gitToolsPath).toBe("draft.ts");
    expect(saved.gitToolsSide).toBe("staged");
    expect(saved.gitToolsReviewOpen).toBe(true);
    expect(saved.historyQuery).toBe("saved query");
  });
});

describe("repository history", () => {
  const commits = [
    { sha: "abc123", subject: "Fix keyboard input", authorName: "Sam", isOnBase: false },
    { sha: "def456", subject: "Create library", authorName: "Jo", isOnBase: true },
  ];
  it("includes base history and restricts Ahead to the existing workspace classification", () => {
    expect(filterRepositoryHistory(commits, "", "recent")).toEqual(commits);
    expect(filterRepositoryHistory(commits, "", "ahead")).toEqual([commits[0]]);
  });
  it("searches messages, author and SHA without inventing older commits", () => {
    for (const query of [" FIX ", "sam", "ABC"])
      expect(filterRepositoryHistory(commits, query, "recent")).toEqual([commits[0]]);
    expect(filterRepositoryHistory(commits, "missing", "recent")).toEqual([]);
  });
});

describe("registered repository workspaces", () => {
  it("excludes other projects, archived and archiving workspaces", () => {
    expect(isRepositoryWorkspace({ projectId: "approved", status: "ready" }, "approved")).toBe(
      true,
    );
    expect(isRepositoryWorkspace({ projectId: "other", status: "ready" }, "approved")).toBe(false);
    expect(isRepositoryWorkspace({ projectId: "approved", status: "archived" }, "approved")).toBe(
      false,
    );
    expect(
      isRepositoryWorkspace(
        { projectId: "approved", status: "ready", archivingAt: "now" },
        "approved",
      ),
    ).toBe(false);
    expect(isRepositoryWorkspace(null, "approved")).toBe(false);
  });
});

describe("repository panel behind the phone Explorer", () => {
  it("stays active inside the Explorer and pauses only the pane the Explorer hides", () => {
    const open = { compact: true, explorerOpen: true };
    expect(isCoveredByExplorer({ ...open, host: "explorer" })).toBe(false);
    expect(isCoveredByExplorer({ ...open, host: "main" })).toBe(true);
    expect(isCoveredByExplorer({ ...open, explorerOpen: false, host: "main" })).toBe(false);
    expect(isCoveredByExplorer({ ...open, compact: false, host: "main" })).toBe(false);
  });
});

it("restores the saved Graph view", () => {
  expect(repositoryStateSchema.parse({ historyScope: "graph" }).historyScope).toBe("graph");
});
