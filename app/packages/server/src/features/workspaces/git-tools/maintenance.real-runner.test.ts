import { execFileSync } from "node:child_process";
import { realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, expect, test } from "vitest";
import { ownedGitExecutionAvailable } from "../../../utils/git-owned-process.js";
import { createRunGitCommand } from "../../../utils/run-git-command.js";
import { GIT_MAINTENANCE_COMMANDS, RepositoryMaintenance } from "./maintenance.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

// Exercises the production runner (owned process tree; the Windows job helper where present).
const available = ownedGitExecutionAvailable();
const dirs: string[] = [];
afterAll(async () => {
  for (const dir of dirs) await removeTempDir(dir);
});

test.skipIf(!available)(
  "the production Git runner completes a confirmed run",
  async () => {
    const root = await realpath(await createTempDir("amble-maint-real-", { cleanup: "manual" }));
    dirs.push(root);
    const run = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: root,
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: "t",
          GIT_AUTHOR_EMAIL: "t@t",
          GIT_COMMITTER_NAME: "t",
          GIT_COMMITTER_EMAIL: "t@t",
        },
      });
    run("init", "-q", "-b", "main");
    await writeFile(path.join(root, "a.txt"), "a");
    run("add", ".");
    run("commit", "-q", "-m", "init");
    run("repack", "-q", "-d");
    const maintenance = new RepositoryMaintenance({
      authorize: async () => true,
      resolveWorkspace: async () => ({ cwd: root, repositoryRoot: root }),
      runGit: createRunGitCommand("maintenance-real-runner-test"),
    });
    await maintenance.handle("w", {
      action: "run",
      confirmation: { repositoryPath: root, commands: [...GIT_MAINTENANCE_COMMANDS] },
    });
    let view = await maintenance.handle("w", { action: "status" });
    for (let i = 0; i < 300 && view.state === "running"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      view = await maintenance.handle("w", { action: "status" });
    }
    expect(view.state).toBe("completed");
  },
  60_000,
);
