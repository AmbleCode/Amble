import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pino from "pino";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import type { NativeReviewTarget } from "@getpaseo/protocol/native-review";
import type { NativeReviewSource } from "@getpaseo/protocol/provider-workbench";
import { CheckoutDiffManager } from "../../../server/checkout-diff-manager.js";
import { createWorkspaceRuntimeStore } from "../../../server/workspace-runtime-store/index.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { handleNativeReviewRequest, type NativeReviewSessionContext } from "./session-handler.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

describe("native review source", () => {
  let cwd: string;
  let manager: CheckoutDiffManager;
  const git = (...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const commit = (message: string) =>
    git("-c", "commit.gpgsign=false", "commit", "-am", message, "--allow-empty");

  beforeEach(async () => {
    cwd = await createTempDir("native-review-source-", { cleanup: "manual" });
    manager = new CheckoutDiffManager({
      logger: pino({ level: "silent" }),
      paseoHome: cwd,
      workspaceRuntimeStore: createWorkspaceRuntimeStore(),
      workspaceGitService: {
        requestWorkingTreeWatch: async (root) => ({ repoRoot: root, unsubscribe() {} }),
      },
    });
    git("init", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "core.autocrlf", "false");
    await mkdir(join(cwd, "sub"));
    await writeFile(join(cwd, "sub", "a.ts"), "one\n");
    git("add", ".");
    commit("base");
  });
  afterEach(async () => {
    await manager.dispose();
    await removeTempDir(cwd);
  });

  async function start(directory: string, target: NativeReviewTarget) {
    let source: NativeReviewSource | undefined;
    const context: NativeReviewSessionContext = {
      isCleanedUp: () => false,
      allowsWorkspaceWrite: () => true,
      assertTurnAllowed: () => {},
      actor: () => context,
      agentManager: () => ({
        getAgent: () =>
          ({ workspaceId: "w", cwd: directory, config: { provider: "claude" } }) as never,
        inspectNativeReview: async () => "token",
        startNativeReview: async (input) => {
          source = input.source;
          return "turn";
        },
      }),
      emit: () => {},
      readDiff: (path, compare) => manager.read({ cwd: path, compare }),
      isRepositoryRoot: async (path) =>
        !(await runGitCommand(["rev-parse", "--show-prefix"], { cwd: path })).stdout.trim(),
    };
    await handleNativeReviewRequest(context, {
      type: "agent.native_review.request",
      requestId: "r",
      agentId: "a",
      workspaceId: "w",
      cwd: directory,
      action: "start",
      token: "token",
      target,
    });
    return source;
  }

  test("uncommitted review pins the diff identity the app reads back", async () => {
    await writeFile(join(cwd, "sub", "a.ts"), "two\n");
    const source = await start(cwd, { type: "uncommittedChanges" });
    const seen = await manager.read({ cwd, compare: { mode: "uncommitted" } });
    expect(source?.revision).toBe(seen.reviewContext?.revision);
    expect(source?.files).toEqual([{ path: "sub/a.ts", revision: seen.files[0]?.contentRevision }]);
    await writeFile(join(cwd, "sub", "a.ts"), "three\n");
    await manager.scheduleRefreshForCwd(cwd);
    const later = await manager.read({ cwd, compare: { mode: "uncommitted" } });
    expect(later.reviewContext?.revision).not.toBe(source?.revision);
  });

  test("branch review pins the comparison against the named branch", async () => {
    git("checkout", "-b", "feature");
    await writeFile(join(cwd, "sub", "a.ts"), "two\n");
    commit("change");
    const source = await start(cwd, { type: "baseBranch", branch: "main" });
    const seen = await manager.read({
      cwd,
      compare: { mode: "base", comparisonBaseRef: "refs/heads/main" },
    });
    expect(source?.revision).toBe(seen.reviewContext?.revision);
    expect(source?.files.map((file) => file.path)).toEqual(["sub/a.ts"]);
  });

  test("branch review finds a branch that only exists on the remote", async () => {
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    git("checkout", "-b", "feature");
    await writeFile(join(cwd, "sub", "a.ts"), "two\n");
    commit("change");
    const source = await start(cwd, { type: "baseBranch", branch: "origin/main" });
    expect(source?.files.map((file) => file.path)).toEqual(["sub/a.ts"]);
  });

  test("runs without a source when findings could not be matched to the diff", async () => {
    await writeFile(join(cwd, "sub", "a.ts"), "two\n");
    expect(await start(join(cwd, "sub"), { type: "uncommittedChanges" })).toBeUndefined();
    expect(await start(cwd, { type: "baseBranch", branch: "missing" })).toBeUndefined();
  });

  test("a commit review keeps pinning the commit", async () => {
    const sha = git("rev-parse", "HEAD");
    expect(await start(cwd, { type: "commit", sha })).toEqual({
      revision: sha,
      branch: null,
      files: [],
    });
  });
});
