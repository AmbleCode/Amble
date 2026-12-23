import { afterEach, expect, test } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { GitToolsSnapshot, GitToolsOperation } from "@getpaseo/protocol/git-tools";
import type { GitReplayState, GitReplayPreview } from "@getpaseo/protocol/git-replay";
import { GitToolsService } from "./index.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { assertDeveloperHistoricalSourceAccess } from "../../../server/file-explorer/service.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { root: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    await fixture.service.dispose();
    await removeTempDir(fixture.root);
  }
});
test("public service composes durable private plan and guards destructive/stale operations without changing Git", async () => {
  const root = await createTempDir("amble-replay-service-", { cleanup: "manual" });
  const cwd = path.join(root, "repo");
  const home = path.join(root, "private");
  await mkdir(cwd);
  await mkdir(home, { mode: 0o700 });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "base\n");
  await git("add", ".");
  await git("commit", "-m", "base");
  await git("branch", "base");
  await writeFile(path.join(cwd, "a.txt"), "one\n");
  await git("commit", "-am", "one");
  let allowed = true;
  const service = new GitToolsService({
    replayHome: home,
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    invalidate: async () => {},
    authorizeHistoricalPath: async (_id, p) => {
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath: p });
        return true;
      } catch {
        return false;
      }
    },
    trustedReplayRuntime: async () => {
      throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
    },
  });
  fixtures.push({ root, service });
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const execute = async (operation: GitToolsOperation) => {
    const state = await snapshot();
    return service.execute("w", operation, state.head, state.stateToken);
  };
  const originalHead = (await git("rev-parse", "HEAD")).trim();
  const originalIndex = await readFile(path.join(cwd, ".git", "index"));
  const preview = (await service.read("w", {
    kind: "replayPreview",
    upstream: "base",
  })) as GitReplayPreview;
  expect(preview.runtime.available).toBe(false);
  const saved = await execute({
    kind: "replayPlanSave",
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps: preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
  });
  expect(saved.replay?.phase).toBe("planned");
  const inspected = (await service.read("w", {
    kind: "replayInspect",
    planId: saved.replay!.plan!.planId,
  })) as GitReplayState;
  expect(inspected.allowedActions).toEqual(["discard"]);
  await expect(
    execute({
      kind: "replayStart",
      planId: inspected.plan!.planId,
      revision: inspected.plan!.revision,
      confirm: true,
    }),
  ).rejects.toThrow("GIT_TOOLS_UNSUPPORTED");
  const current = await snapshot();
  await expect(
    service.execute(
      "w",
      {
        kind: "replayDiscard",
        planId: inspected.plan!.planId,
        revision: inspected.plan!.revision,
        confirm: true,
      },
      current.head,
      "f".repeat(64),
    ),
  ).rejects.toThrow("STALE_STATE");
  const cleared = await execute({
    kind: "replayDiscard",
    planId: inspected.plan!.planId,
    revision: inspected.plan!.revision,
    confirm: true,
  });
  expect(cleared.replay!.savedPlans).toEqual([]);
  expect((await git("rev-parse", "HEAD")).trim()).toBe(originalHead);
  expect(await readFile(path.join(cwd, ".git", "index"))).toEqual(originalIndex);
  allowed = false;
  await expect(service.read("w", { kind: "replayInspect" })).rejects.toThrow("DENIED");
}, 90000);
