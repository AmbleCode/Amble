// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, test } from "vitest";

import {
  deriveProjectServiceSlug,
  deriveProjectSlug,
  parseGitHubRepoNameFromRemote,
} from "./workspace-git-metadata.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

function runGit(cwd: string, args: string[]): void {
  execFileSync("git", args, {
    cwd,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function createWorkspace(directoryName: string): string {
  return createTempDirSync(`${directoryName}-`, { cleanup: "manual" });
}

function createGitWorkspace(directoryName: string, remoteUrl?: string): string {
  const cwd = createWorkspace(directoryName);
  runGit(cwd, ["init"]);
  if (remoteUrl !== undefined) {
    runGit(cwd, ["config", "remote.origin.url", remoteUrl]);
  }
  return cwd;
}

describe("parseGitHubRepoNameFromRemote", () => {
  test.each([
    ["https://github.com/anthropics/claude-code.git", "claude-code"],
    ["http://github.com/anthropics/claude-code.git", "claude-code"],
    ["git@github.com:anthropics/claude-code.git", "claude-code"],
    ["ssh://git@github.com/anthropics/claude-code.git", "claude-code"],
    ["https://github.com/anthropics/claude-code", "claude-code"],
    ["https://github.com/acme/repo.with.dots.git", "repo.with.dots"],
    ["https://github.com/acme/Claude Code.git", "Claude Code"],
    ["https://github.com/acme/Repo_Name! 2026.git", "Repo_Name! 2026"],
  ])("extracts %s as %s", (remoteUrl, repoName) => {
    expect(parseGitHubRepoNameFromRemote(remoteUrl)).toBe(repoName);
  });

  test("returns null for non-GitHub remotes", () => {
    expect(parseGitHubRepoNameFromRemote("git@gitlab.com:anthropics/claude-code.git")).toBeNull();
  });

  test.each([
    "https://gitlab.example/mirror/github.com/acme/claude-code.git",
    "ssh://git@gitlab.example/mirror/github.com/acme/claude-code.git",
  ])("returns null for embedded GitHub paths in non-GitHub remotes: %s", (remoteUrl) => {
    expect(parseGitHubRepoNameFromRemote(remoteUrl)).toBeNull();
  });
});

describe("deriveProjectSlug", () => {
  let tmpDirs: string[];

  beforeEach(() => {
    tmpDirs = [];
  });

  afterEach(() => {
    for (const tmpDir of tmpDirs) {
      removeTempDirSync(tmpDir);
    }
  });

  function track(cwd: string): string {
    tmpDirs.push(cwd);
    return cwd;
  }

  test.each([
    ["https://github.com/acme/repo.with.dots.git", "repo-with-dots"],
    ["http://github.com/acme/http-repo.git", "http-repo"],
    ["git@github.com:acme/scp-repo.git", "scp-repo"],
    ["ssh://git@github.com/acme/ssh-repo.git", "ssh-repo"],
    ["https://github.com/acme/Claude Code.git", "claude-code"],
    ["https://github.com/acme/Repo_Name! 2026.git", "repo-name-2026"],
  ])("slugifies the GitHub repo name from %s", (remoteUrl, expectedSlug) => {
    const cwd = track(createGitWorkspace("fallback-name", remoteUrl));

    expect(deriveProjectSlug(cwd, remoteUrl)).toBe(expectedSlug);
  });

  test("uses only the repo name, so identical repo names collide across owners", () => {
    const acmeCwd = track(
      createGitWorkspace("acme-fallback", "https://github.com/acme/claude-code"),
    );
    const otherCwd = track(
      createGitWorkspace("other-fallback", "https://github.com/other/claude-code"),
    );

    expect(deriveProjectSlug(acmeCwd, "https://github.com/acme/claude-code")).toBe("claude-code");
    expect(deriveProjectSlug(otherCwd, "https://github.com/other/claude-code")).toBe("claude-code");
  });

  test("falls through to the cwd basename for non-GitHub remotes", () => {
    const parentDir = track(createTempDirSync("non-github-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "My Local Repo");
    mkdirSync(cwd);
    runGit(cwd, ["init"]);
    runGit(cwd, ["config", "remote.origin.url", "git@gitlab.com:acme/claude-code.git"]);

    expect(deriveProjectSlug(cwd, "git@gitlab.com:acme/claude-code.git")).toBe("my-local-repo");
  });

  test("falls through to the cwd basename for embedded GitHub paths in non-GitHub remotes", () => {
    const parentDir = track(createTempDirSync("embedded-github-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "Embedded GitHub Path");
    mkdirSync(cwd);
    runGit(cwd, ["init"]);
    runGit(cwd, [
      "config",
      "remote.origin.url",
      "https://gitlab.example/mirror/github.com/acme/claude-code.git",
    ]);

    expect(
      deriveProjectSlug(cwd, "https://gitlab.example/mirror/github.com/acme/claude-code.git"),
    ).toBe("embedded-github-path");
  });

  test("falls through to the cwd basename for an empty remote", () => {
    const parentDir = track(createTempDirSync("empty-remote-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "Empty Remote Repo");
    mkdirSync(cwd);
    runGit(cwd, ["init"]);
    runGit(cwd, ["config", "remote.origin.url", ""]);

    expect(deriveProjectSlug(cwd)).toBe("empty-remote-repo");
  });

  test("falls through to the cwd basename when the remote is missing", () => {
    const parentDir = track(createTempDirSync("missing-remote-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "Missing Remote Repo");
    mkdirSync(cwd);
    runGit(cwd, ["init"]);

    expect(deriveProjectSlug(cwd)).toBe("missing-remote-repo");
  });

  test("uses the cwd basename for a non-git directory", () => {
    const parentDir = track(createTempDirSync("plain-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "Plain Directory");
    mkdirSync(cwd);

    expect(deriveProjectSlug(cwd)).toBe("plain-directory");
  });

  test("uses the cwd basename when no directory name is provided", () => {
    const parentDir = track(createTempDirSync("basename-project-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "Basename Project!");
    mkdirSync(cwd);

    expect(deriveProjectSlug(cwd)).toBe("basename-project");
  });

  test("uses untitled when the project source collapses to an empty hostname label", () => {
    const parentDir = track(createTempDirSync("empty-project-parent-", { cleanup: "manual" }));
    const cwd = path.join(parentDir, "日本語");
    mkdirSync(cwd);

    expect(deriveProjectSlug(cwd)).toBe("untitled");
  });
});

describe("deriveProjectServiceSlug", () => {
  test("keeps same-basename exact projects distinct and stable", () => {
    const first = { projectId: "prj_aaaaaaaaaaaaaaaa", rootPath: "/repo-a/app" };
    const second = { projectId: "prj_bbbbbbbbbbbbbbbb", rootPath: "/repo-b/app" };

    expect(deriveProjectServiceSlug(first)).toBe(deriveProjectServiceSlug(first));
    expect(deriveProjectServiceSlug(first)).not.toBe(deriveProjectServiceSlug(second));
  });
});
