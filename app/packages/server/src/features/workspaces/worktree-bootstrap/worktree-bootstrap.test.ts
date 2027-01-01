// src/main/git/worktree-shared-directories.ts (MIT). Amble tests use real Git
// repositories and temporary worktrees.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { writeFile as writeFileAsync } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepareWorktreeBootstrap, readWorktreeBootstrapConfig } from "./index.js";
import type { WorktreeBootstrapReport } from "./types.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

function git(cwd: string, args: string[]): string {
  return execFileSync("git", ["-c", "commit.gpgsign=false", ...args], {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
  }).trim();
}

function createRepository(root: string): string {
  const repoDir = join(root, "repo");
  mkdirSync(repoDir, { recursive: true });
  git(repoDir, ["init", "-b", "main"]);
  git(repoDir, ["config", "user.email", "test@test.com"]);
  git(repoDir, ["config", "user.name", "Test"]);
  // Deterministic checkout bytes on Windows; otherwise `git worktree add`
  // converts LF to CRLF and the tracked-file assertion sees "committed\r\n".
  git(repoDir, ["config", "core.autocrlf", "false"]);
  writeFileSync(join(repoDir, "README.md"), "tracked\n");
  writeFileSync(join(repoDir, ".gitignore"), ".env\n.vscode/\nnode_modules/\nconfig/\n");
  git(repoDir, ["add", "."]);
  git(repoDir, ["commit", "-m", "initial"]);
  return repoDir;
}

let worktreeCounter = 0;

function addWorktree(repoDir: string, root: string): string {
  worktreeCounter += 1;
  const worktreePath = join(root, `worktree-${worktreeCounter}`);
  git(repoDir, ["worktree", "add", "-q", "-b", `wt-${worktreeCounter}`, worktreePath, "main"]);
  return worktreePath;
}

function createDirLink(target: string, linkPath: string): void {
  symlinkSync(target, linkPath, process.platform === "win32" ? "junction" : "dir");
}

function writeIgnore(repoDir: string, lines: string[]): void {
  writeFileSync(join(repoDir, ".gitignore"), `${lines.join("\n")}\n`);
}

function warningCodes(warnings: readonly { code: string }[]): string[] {
  return warnings.map((warning) => warning.code);
}

function copyShares(...sharedDirectories: string[]) {
  return { worktree: { sharedDirectories, sharedDirectoryMode: "copy" } };
}

function sharedDirectoryFixtures(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `dir-${index}`);
}

function entryFor(report: WorktreeBootstrapReport, path: string) {
  return report.entries.filter((entry) => entry.path === path);
}

describe("worktree bootstrap", () => {
  let root: string;
  let repoDir: string;

  beforeEach(() => {
    root = realpathSync(createTempDirSync("amble-worktree-bootstrap-", { cleanup: "manual" }));
    repoDir = createRepository(root);
  });

  afterEach(() => {
    removeTempDirSync(root);
  });

  describe("copying shared directories", () => {
    it("never overwrites a directory already present in the worktree", async () => {
      // Expected-red differential: removing the destination_exists guard in
      // inspectDestination makes this test overwrite "stale" and fail.
      mkdirSync(join(repoDir, "config"), { recursive: true });
      writeFileSync(join(repoDir, "config", ".env"), "fresh\n");
      const worktreePath = addWorktree(repoDir, root);
      mkdirSync(join(worktreePath, "config"), { recursive: true });
      writeFileSync(join(worktreePath, "config", ".env"), "stale\n");

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: copyShares("config"),
      });

      expect(entryFor(report, "config")[0]).toMatchObject({
        status: "skipped",
        reason: "destination_exists",
      });
      expect(readFileSync(join(worktreePath, "config", ".env"), "utf8")).toBe("stale\n");
    });

    it("denies a source link that resolves outside the repository", async () => {
      const outsideDir = join(root, "outside-secrets");
      mkdirSync(outsideDir, { recursive: true });
      writeFileSync(join(outsideDir, "token"), "outside\n");
      createDirLink(outsideDir, join(repoDir, "leak-dir"));
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: copyShares("leak-dir"),
      });

      expect(entryFor(report, "leak-dir")[0]).toMatchObject({
        status: "skipped",
        reason: "symlink_escape",
      });
      expect(existsSync(join(worktreePath, "leak-dir"))).toBe(false);
    });

    it("denies a directory link nested inside a copied directory", async () => {
      const outsideDir = join(root, "outside-nested");
      mkdirSync(outsideDir, { recursive: true });
      mkdirSync(join(repoDir, "bundle"), { recursive: true });
      writeFileSync(join(repoDir, "bundle", "safe.txt"), "safe\n");
      createDirLink(outsideDir, join(repoDir, "bundle", "escape"));
      writeIgnore(repoDir, [".env", ".vscode/", "node_modules/", "config/", "bundle/"]);
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: copyShares("bundle"),
      });

      expect(entryFor(report, "bundle")[0]).toMatchObject({
        status: "skipped",
        reason: "symlink_escape",
      });
      expect(existsSync(join(worktreePath, "bundle"))).toBe(false);
    });

    it("removes a partially copied directory when a copy fails, then continues", async () => {
      mkdirSync(join(repoDir, "config"), { recursive: true });
      writeFileSync(join(repoDir, "config", "first"), "first-entry\n");
      mkdirSync(join(repoDir, ".vscode"), { recursive: true });
      writeFileSync(join(repoDir, ".vscode", "settings.json"), "settings\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: copyShares(".vscode", "config"),
        deps: {
          copyFile: async (source, destination) => {
            if (source.endsWith("settings.json")) {
              await writeFileAsync(destination, "partial");
              throw new Error("simulated disk failure");
            }
            await writeFileAsync(destination, readFileSync(source), { flag: "wx" });
          },
        },
      });

      expect(entryFor(report, ".vscode")[0]).toMatchObject({
        status: "failed",
        reason: "copy_failed",
      });
      expect(existsSync(join(worktreePath, ".vscode"))).toBe(false);
      expect(readFileSync(join(worktreePath, "config", "first"), "utf8")).toBe("first-entry\n");
      expect(entryFor(report, "config")[0]).toMatchObject({ status: "copied" });
    });

    it("leaves .worktreeinclude entries to the bundled plugin", async () => {
      writeFileSync(join(repoDir, ".env"), "secret\n");
      writeFileSync(join(repoDir, ".worktreeinclude"), ".env\n*.local\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(report).toEqual({
        entries: [],
        warnings: [],
        counts: { copied: 0, linked: 0, skipped: 0, failed: 0 },
      });
      expect(existsSync(join(worktreePath, ".env"))).toBe(false);
    });
  });

  describe("current-authority fence", () => {
    it("aborts before creating anything when the fence rejects immediately", async () => {
      mkdirSync(join(repoDir, "config"), { recursive: true });
      writeFileSync(join(repoDir, "config", ".env"), "secret\n");
      const worktreePath = addWorktree(repoDir, root);
      const revoked = new Error("workspace was archived");

      await expect(
        prepareWorktreeBootstrap({
          repoRoot: repoDir,
          worktreePath,
          projectConfig: copyShares("config"),
          assertCurrent: () => {
            throw revoked;
          },
        }),
      ).rejects.toBe(revoked);

      expect(existsSync(join(worktreePath, "config"))).toBe(false);
    });

    it("aborts before the next mutation when authority is revoked mid-run", async () => {
      mkdirSync(join(repoDir, "config"), { recursive: true });
      writeFileSync(join(repoDir, "config", "first"), "first-entry\n");
      mkdirSync(join(repoDir, ".vscode"), { recursive: true });
      writeFileSync(join(repoDir, ".vscode", "settings.json"), "settings\n");
      const worktreePath = addWorktree(repoDir, root);
      const revoked = new Error("session was revoked");
      let revokedNow = false;

      await expect(
        prepareWorktreeBootstrap({
          repoRoot: repoDir,
          worktreePath,
          projectConfig: copyShares("config", ".vscode"),
          assertCurrent: () => {
            if (revokedNow) throw revoked;
          },
          deps: {
            copyFile: async (source, destination) => {
              await writeFileAsync(destination, readFileSync(source), { flag: "wx" });
              if (source.endsWith("first")) revokedNow = true;
            },
          },
        }),
      ).rejects.toBe(revoked);

      expect(existsSync(join(worktreePath, ".vscode"))).toBe(false);
    });
  });

  describe("shared directories", () => {
    it("links an ignored dependency directory in link mode", async () => {
      mkdirSync(join(repoDir, "node_modules", "dep"), { recursive: true });
      writeFileSync(join(repoDir, "node_modules", "dep", "index.js"), "module.exports = 1\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: { worktree: { sharedDirectories: ["node_modules"] } },
      });

      const shared = join(worktreePath, "node_modules");
      expect(entryFor(report, "node_modules")[0]).toEqual({
        path: "node_modules",
        operation: "share",
        status: "linked",
        kind: "directory",
        mode: "link",
      });
      expect(lstatSync(shared).isSymbolicLink()).toBe(true);
      expect(readFileSync(join(shared, "dep", "index.js"), "utf8")).toBe("module.exports = 1\n");
      expect(readFileSync(join(repoDir, "node_modules", "dep", "index.js"), "utf8")).toBe(
        "module.exports = 1\n",
      );
    });

    it("copies instead of linking when copy mode is configured", async () => {
      mkdirSync(join(repoDir, "node_modules", "dep"), { recursive: true });
      writeFileSync(join(repoDir, "node_modules", "dep", "index.js"), "source\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: {
          worktree: { sharedDirectories: ["node_modules"], sharedDirectoryMode: "copy" },
        },
      });

      const shared = join(worktreePath, "node_modules");
      expect(entryFor(report, "node_modules")[0]).toMatchObject({
        status: "copied",
        mode: "copy",
      });
      expect(lstatSync(shared).isSymbolicLink()).toBe(false);
      writeFileSync(join(shared, "dep", "index.js"), "worktree only\n");
      expect(readFileSync(join(repoDir, "node_modules", "dep", "index.js"), "utf8")).toBe(
        "source\n",
      );
    });

    it("reports a refused link as recoverable and keeps the share uncreated", async () => {
      mkdirSync(join(repoDir, "node_modules", "dep"), { recursive: true });
      writeFileSync(join(repoDir, "node_modules", "dep", "index.js"), "source\n");
      mkdirSync(join(repoDir, "cache"), { recursive: true });
      writeFileSync(join(repoDir, "cache", "entry"), "cache\n");
      writeIgnore(repoDir, [".env", ".vscode/", "node_modules/", "config/", "cache/"]);
      const worktreePath = addWorktree(repoDir, root);
      let linkAttempts = 0;

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: { worktree: { sharedDirectories: ["node_modules", "cache"] } },
        deps: {
          createDirectoryLink: async () => {
            linkAttempts += 1;
            throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
          },
        },
      });

      expect(linkAttempts).toBe(2);
      expect(entryFor(report, "node_modules")[0]).toMatchObject({
        status: "skipped",
        reason: "link_failed",
      });
      expect(entryFor(report, "cache")[0]).toMatchObject({
        status: "skipped",
        reason: "link_failed",
      });
      expect(existsSync(join(worktreePath, "node_modules"))).toBe(false);
      expect(existsSync(join(worktreePath, "cache"))).toBe(false);
    });

    it("refuses tracked, unignored and missing shared directories", async () => {
      mkdirSync(join(repoDir, "tracked-dir"), { recursive: true });
      writeFileSync(join(repoDir, "tracked-dir", "file.txt"), "tracked\n");
      git(repoDir, ["add", "tracked-dir"]);
      git(repoDir, ["commit", "-m", "tracked directory"]);
      mkdirSync(join(repoDir, "plain-dir"), { recursive: true });
      writeFileSync(join(repoDir, "plain-dir", "file.txt"), "plain\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: {
          worktree: {
            sharedDirectories: ["tracked-dir", "plain-dir", "missing-dir"],
          },
        },
      });

      expect(entryFor(report, "tracked-dir")[0]).toMatchObject({
        status: "skipped",
        reason: "tracked_source",
      });
      expect(entryFor(report, "plain-dir")[0]).toMatchObject({
        status: "skipped",
        reason: "not_ignored",
      });
      expect(entryFor(report, "missing-dir")[0]).toMatchObject({
        status: "skipped",
        reason: "missing_source",
      });
    });

    it("rejects invalid and unbounded shared-directory configuration", () => {
      const normalized = readWorktreeBootstrapConfig({
        worktree: {
          sharedDirectories: ["node_modules", "../../outside", "/absolute", "*.cache", 42],
          sharedDirectoryMode: "hardlink",
        },
      });

      expect(normalized.config).toEqual({
        sharedDirectories: ["node_modules"],
        sharedDirectoryMode: "link",
      });
      expect(warningCodes(normalized.warnings)).toEqual([
        "invalid_shared_directory",
        "invalid_shared_directory",
        "invalid_shared_directory",
        "invalid_shared_directory",
        "invalid_shared_directory",
      ]);

      const tooMany = readWorktreeBootstrapConfig({
        worktree: { sharedDirectories: sharedDirectoryFixtures(101) },
      });
      expect(tooMany.config.sharedDirectories).toHaveLength(100);
      expect(warningCodes(tooMany.warnings)).toContain("shared_directory_limit");
    });
  });
});
