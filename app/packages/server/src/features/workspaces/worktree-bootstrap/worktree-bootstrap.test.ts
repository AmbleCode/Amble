// src/main/git/worktree-shared-directories.ts (MIT). Amble tests use real Git
// repositories and temporary worktrees.

import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { writeFile as writeFileAsync } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prepareWorktreeBootstrap, readWorktreeBootstrapConfig } from "./index.js";
import { parseWorktreeIncludeEntries } from "./include-file.js";
import { WORKTREE_INCLUDE_FILE, type WorktreeBootstrapReport } from "./types.js";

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
    root = realpathSync(mkdtempSync(join(tmpdir(), "amble-worktree-bootstrap-")));
    repoDir = createRepository(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });

  describe("include file parsing", () => {
    it("accepts literal paths and rejects absolute, parent, git and glob entries", () => {
      const declarations = parseWorktreeIncludeEntries(
        [
          "# copied secrets and editor settings",
          "",
          "./.env",
          ".vscode/",
          ".env",
          "../../escape.env",
          "/etc/passwd",
          "C:\\Windows\\win.ini",
          "*.log",
          "!keep.env",
          ".git/config",
          "nested/.git/config",
        ].join("\r\n"),
      );

      const accepted: string[] = [];
      const rejected: Array<[string, string | undefined]> = [];
      for (const declaration of declarations) {
        if (declaration.path) accepted.push(declaration.path);
        else rejected.push([declaration.raw, declaration.rejection]);
      }

      expect(accepted).toEqual([".env", ".vscode"]);
      expect(rejected).toEqual([
        ["../../escape.env", "unsafe_path"],
        ["/etc/passwd", "unsafe_path"],
        ["C:\\Windows\\win.ini", "unsafe_path"],
        ["*.log", "unsupported_glob"],
        ["!keep.env", "unsupported_glob"],
        [".git/config", "unsafe_path"],
        ["nested/.git/config", "unsafe_path"],
      ]);
    });
  });

  describe("copying declared includes", () => {
    it("copies ignored files and directories without reporting file contents", async () => {
      writeFileSync(join(repoDir, ".env"), "SECRET_TOKEN=not-logged\n");
      mkdirSync(join(repoDir, ".vscode"), { recursive: true });
      writeFileSync(join(repoDir, ".vscode", "settings.json"), '{"editor.tabSize":2}\n');
      writeFileSync(join(repoDir, "notes.txt"), "untracked but not ignored\n");
      writeFileSync(
        join(repoDir, WORKTREE_INCLUDE_FILE),
        ".env\n.vscode\n.env.missing\nREADME.md\nnotes.txt\n",
      );
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(report.includeFile).toEqual({ present: true, declaredEntries: 5 });
      expect(readFileSync(join(worktreePath, ".env"), "utf8")).toBe("SECRET_TOKEN=not-logged\n");
      expect(readFileSync(join(worktreePath, ".vscode", "settings.json"), "utf8")).toBe(
        '{"editor.tabSize":2}\n',
      );
      expect(entryFor(report, ".env")).toEqual([
        { path: ".env", operation: "copy", status: "copied", kind: "file" },
      ]);
      expect(entryFor(report, ".vscode")).toEqual([
        { path: ".vscode", operation: "copy", status: "copied", kind: "directory" },
      ]);
      expect(entryFor(report, ".env.missing")[0]).toMatchObject({
        status: "skipped",
        reason: "missing_source",
      });
      expect(entryFor(report, "README.md")[0]).toMatchObject({
        status: "skipped",
        reason: "tracked_source",
      });
      expect(entryFor(report, "notes.txt")[0]).toMatchObject({
        status: "skipped",
        reason: "not_ignored",
      });
      expect(report.counts).toEqual({ copied: 2, linked: 0, skipped: 3, failed: 0 });
      expect(JSON.stringify(report)).not.toContain("not-logged");
    });

    it("skips an entry inside a submodule without failing the rest of the batch", async () => {
      const submoduleSource = join(root, "submodule-source");
      mkdirSync(submoduleSource, { recursive: true });
      git(submoduleSource, ["init", "-b", "main"]);
      git(submoduleSource, ["config", "user.email", "test@test.com"]);
      git(submoduleSource, ["config", "user.name", "Test"]);
      writeFileSync(join(submoduleSource, "lib.txt"), "lib\n");
      git(submoduleSource, ["add", "."]);
      git(submoduleSource, ["commit", "-m", "initial"]);
      git(repoDir, [
        "-c",
        "protocol.file.allow=always",
        "submodule",
        "add",
        submoduleSource,
        "vendor",
      ]);
      git(repoDir, ["commit", "-m", "add submodule"]);
      writeFileSync(join(repoDir, "vendor", "local.env"), "INSIDE=1\n");
      writeFileSync(join(repoDir, ".env"), "OUTSIDE=1\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "vendor/local.env\n.env\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, ".env")).toEqual([
        { path: ".env", operation: "copy", status: "copied", kind: "file" },
      ]);
      expect(entryFor(report, "vendor/local.env")[0]).toMatchObject({
        status: "skipped",
        reason: "not_ignored",
      });
      expect(readFileSync(join(worktreePath, ".env"), "utf8")).toBe("OUTSIDE=1\n");
      expect(existsSync(join(worktreePath, "vendor", "local.env"))).toBe(false);
    });

    it("refuses a tracked file even when an ignore pattern matches it", async () => {
      writeFileSync(join(repoDir, "forced.env"), "committed\n");
      writeFileSync(join(repoDir, ".gitignore"), ".env\nforced.env\n.vscode/\nnode_modules/\n");
      git(repoDir, ["add", "-f", "forced.env", ".gitignore"]);
      git(repoDir, ["commit", "-m", "track forced"]);
      // The source keeps a different working-copy value. If bootstrap copied (or
      // overwrote) this tracked path, the new worktree would carry "local ...".
      writeFileSync(join(repoDir, "forced.env"), "local working copy\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "forced.env\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, "forced.env")[0]).toMatchObject({
        status: "skipped",
        reason: "tracked_source",
      });
      expect(readFileSync(join(worktreePath, "forced.env"), "utf8")).toBe("committed\n");
      expect(readFileSync(join(repoDir, "forced.env"), "utf8")).toBe("local working copy\n");
    });

    it("never overwrites a stale copy already present in the worktree", async () => {
      // Expected-red differential: removing the destination_exists guard in
      // inspectDestination makes this test overwrite "stale" and fail.
      writeFileSync(join(repoDir, ".env"), "fresh\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), ".env\n");
      const worktreePath = addWorktree(repoDir, root);
      writeFileSync(join(worktreePath, ".env"), "stale\n");

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, ".env")[0]).toMatchObject({
        status: "skipped",
        reason: "destination_exists",
      });
      expect(readFileSync(join(worktreePath, ".env"), "utf8")).toBe("stale\n");
    });

    it("refuses a destination whose existing ancestor is not a directory", async () => {
      mkdirSync(join(repoDir, "config"), { recursive: true });
      writeFileSync(join(repoDir, "config", ".env"), "nested\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "config/.env\n");
      const worktreePath = addWorktree(repoDir, root);
      writeFileSync(join(worktreePath, "config"), "i am a file\n");

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, "config/.env")[0]).toMatchObject({
        status: "skipped",
        reason: "unsafe_destination_ancestor",
      });
      expect(readFileSync(join(worktreePath, "config"), "utf8")).toBe("i am a file\n");
    });

    it("denies a source link that resolves outside the repository", async () => {
      const outsideDir = join(root, "outside-secrets");
      mkdirSync(outsideDir, { recursive: true });
      writeFileSync(join(outsideDir, "token"), "outside\n");
      createDirLink(outsideDir, join(repoDir, "leak-dir"));
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "leak-dir\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, "leak-dir")[0]).toMatchObject({
        status: "skipped",
        reason: "symlink_escape",
      });
      expect(existsSync(join(worktreePath, "leak-dir"))).toBe(false);
    });

    it("denies a directory link nested inside an included directory", async () => {
      const outsideDir = join(root, "outside-nested");
      mkdirSync(outsideDir, { recursive: true });
      mkdirSync(join(repoDir, "bundle"), { recursive: true });
      writeFileSync(join(repoDir, "bundle", "safe.txt"), "safe\n");
      createDirLink(outsideDir, join(repoDir, "bundle", "escape"));
      writeIgnore(repoDir, [".env", ".vscode/", "node_modules/", "config/", "bundle/"]);
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "bundle\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(entryFor(report, "bundle")[0]).toMatchObject({
        status: "skipped",
        reason: "symlink_escape",
      });
      expect(existsSync(join(worktreePath, "bundle"))).toBe(false);
    });

    it("removes a partially copied directory when a copy fails, then continues", async () => {
      writeFileSync(join(repoDir, ".env"), "first-entry\n");
      mkdirSync(join(repoDir, ".vscode"), { recursive: true });
      writeFileSync(join(repoDir, ".vscode", "settings.json"), "settings\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), ".vscode\n.env\n");
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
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
      expect(readFileSync(join(worktreePath, ".env"), "utf8")).toBe("first-entry\n");
      expect(entryFor(report, ".env")[0]).toMatchObject({ status: "copied" });
    });
  });

  describe("current-authority fence", () => {
    it("aborts before creating anything when the fence rejects immediately", async () => {
      writeFileSync(join(repoDir, ".env"), "secret\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), ".env\n");
      const worktreePath = addWorktree(repoDir, root);
      const revoked = new Error("workspace was archived");

      await expect(
        prepareWorktreeBootstrap({
          repoRoot: repoDir,
          worktreePath,
          projectConfig: null,
          assertCurrent: () => {
            throw revoked;
          },
        }),
      ).rejects.toBe(revoked);

      expect(existsSync(join(worktreePath, ".env"))).toBe(false);
    });

    it("aborts before the next mutation when authority is revoked mid-run", async () => {
      writeFileSync(join(repoDir, ".env"), "first-entry\n");
      mkdirSync(join(repoDir, ".vscode"), { recursive: true });
      writeFileSync(join(repoDir, ".vscode", "settings.json"), "settings\n");
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), ".env\n.vscode\n");
      const worktreePath = addWorktree(repoDir, root);
      const revoked = new Error("session was revoked");
      let revokedNow = false;

      await expect(
        prepareWorktreeBootstrap({
          repoRoot: repoDir,
          worktreePath,
          projectConfig: null,
          assertCurrent: () => {
            if (revokedNow) throw revoked;
          },
          deps: {
            copyFile: async (source, destination) => {
              await writeFileAsync(destination, readFileSync(source), { flag: "wx" });
              if (source.endsWith(".env")) revokedNow = true;
            },
          },
        }),
      ).rejects.toBe(revoked);

      expect(readFileSync(join(worktreePath, ".env"), "utf8")).toBe("first-entry\n");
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

  describe("include file limits", () => {
    it("reports an oversized include file instead of reading it", async () => {
      writeFileSync(join(repoDir, WORKTREE_INCLUDE_FILE), "#".repeat(257 * 1024));
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(report.includeFile).toEqual({ present: true, declaredEntries: 0 });
      expect(warningCodes(report.warnings)).toEqual(["include_file_too_large"]);
      expect(report.entries).toEqual([]);
    });

    it("is a no-op when neither a declaration nor shared directories exist", async () => {
      const worktreePath = addWorktree(repoDir, root);

      const report = await prepareWorktreeBootstrap({
        repoRoot: repoDir,
        worktreePath,
        projectConfig: null,
      });

      expect(report).toEqual({
        includeFile: { present: false, declaredEntries: 0 },
        entries: [],
        warnings: [],
        counts: { copied: 0, linked: 0, skipped: 0, failed: 0 },
      });
    });
  });
});
