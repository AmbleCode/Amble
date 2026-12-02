import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  createGitHistoryRangeReader,
  createGitHistorySkillsFromOwners,
  type GitHistorySkillsAccess,
} from "./index.js";

const projectRoot = path.resolve("registered-project");
const worktreeRoot = path.resolve("worktrees", "feature-branch");

function access(overrides: Partial<GitHistorySkillsAccess> = {}): GitHistorySkillsAccess {
  return {
    projectId: "project",
    workspaceId: "workspace",
    root: worktreeRoot,
    projectRoot,
    current: () => true,
    authorize: async () => true,
    ...overrides,
  };
}

function fixture() {
  const readCatalog = vi.fn(async () => null);
  const preview = vi.fn();
  const apply = vi.fn();
  const resolveProject = vi.fn(async (projectId: string) =>
    projectId === "project"
      ? { projectId, projectName: "Project", rootPath: projectRoot }
      : undefined,
  );
  const ports = createGitHistorySkillsFromOwners({
    range: async () => {
      throw new Error("unused");
    },
    catalog: { readCatalog },
    imports: { preview, apply },
    resolveProject,
  });
  return { ports, readCatalog, preview, apply, resolveProject };
}

test("accepts a worktree analysis root with the registered project as destination", async () => {
  const f = fixture();
  await expect(
    f.ports.readSkill(access(), { target: "agents", namespace: "repo-fix-commits" }),
  ).resolves.toBeNull();
  expect(f.readCatalog).toHaveBeenCalledWith("agents:repo-fix-commits", {
    projectId: "project",
    projectName: "Project",
    rootPath: projectRoot,
  });
});

test("denies a mismatched or arbitrary project destination", async () => {
  const f = fixture();
  await expect(
    f.ports.readSkill(access({ projectRoot: path.resolve("other-project") }), {
      target: "agents",
      namespace: "repo-fix-commits",
    }),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_PROJECT_MISMATCH");
  await expect(
    f.ports.readSkill(access({ projectId: "other" }), {
      target: "agents",
      namespace: "repo-fix-commits",
    }),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_PROJECT_MISMATCH");
  await expect(
    f.ports.readSkill(access({ projectRoot: "relative/project" }), {
      target: "agents",
      namespace: "repo-fix-commits",
    }),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_PROJECT_MISMATCH");
  await expect(
    f.ports.readSkill(access({ root: "relative/worktree" }), {
      target: "agents",
      namespace: "repo-fix-commits",
    }),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_PROJECT_MISMATCH");
});

test("range reader enforces per-commit bounds", async () => {
  const reader = createGitHistoryRangeReader({
    listCommits: async () => ({
      baseOid: "a".repeat(40),
      headOid: "b".repeat(40),
      mergeBaseOid: "a".repeat(40),
      commits: [
        {
          oid: "b".repeat(40),
          parents: ["a".repeat(40)],
          subject: "fix: bounded",
          authoredAt: 0,
        },
      ],
      truncated: false,
    }),
    listCommitFiles: async () => ({
      files: Array.from({ length: 41 }, (_, index) => ({
        path: `src/${index}.ts`,
        status: "modified" as const,
      })),
      truncated: false,
    }),
  });
  await expect(
    reader(access(), {
      base: "main",
      head: "HEAD",
      maxCommits: 50,
      maxFilesPerCommit: 40,
    }),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_SOURCE_INVALID");
});

test("rechecks project destination before the single import write", async () => {
  const f = fixture();
  await expect(
    f.ports.importSkill(
      access({ projectRoot: path.resolve("other-project") }),
      {
        projectId: "project",
        kind: "skill",
        namespace: "repo-fix-commits",
        target: "agents",
        source: "git-history:source",
        files: [{ path: "SKILL.md", content: "# Skill" }],
      },
      "a".repeat(64),
    ),
  ).rejects.toThrow("GIT_HISTORY_SKILLS_PROJECT_MISMATCH");
  expect(f.apply).not.toHaveBeenCalled();
});
