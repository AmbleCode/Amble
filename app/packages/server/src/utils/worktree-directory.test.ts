import { mkdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { resolveDefaultWorktreePath, resolveWorktreeDirectoryTemplate } from "./worktree.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

describe("resolveWorktreeDirectoryTemplate", () => {
  const repoRoot = path.resolve("/code/app");

  test("places a sibling checkout from a relative template with {repo} and {branch}", () => {
    expect(
      resolveWorktreeDirectoryTemplate({
        template: "../{repo}-worktrees/{branch}",
        repoRoot,
        worktreeSlug: "feature-x",
      }),
    ).toBe(path.resolve("/code/app-worktrees/feature-x"));
  });

  test("treats a template without {branch} as a parent folder and appends the branch", () => {
    expect(
      resolveWorktreeDirectoryTemplate({
        template: "~/trees/{repo}",
        repoRoot,
        worktreeSlug: "feature-x",
        homeDir: path.resolve("/home/me"),
      }),
    ).toBe(path.resolve("/home/me/trees/app/feature-x"));
  });

  test("expands {parent}, {home} and absolute templates", () => {
    expect(() =>
      resolveWorktreeDirectoryTemplate({
        template: "/vol/{parent-name}/{branch}",
        repoRoot,
        worktreeSlug: "ignored",
      }),
    ).toThrow("Unknown worktree directory placeholder");
    expect(
      resolveWorktreeDirectoryTemplate({
        template: "{parent}/worktrees/{branch}",
        repoRoot,
        worktreeSlug: "feat",
      }),
    ).toBe(path.resolve("/code/worktrees/feat"));
    expect(
      resolveWorktreeDirectoryTemplate({
        template: "{home}/trees/{repo}/{branch}",
        repoRoot,
        worktreeSlug: "feat",
        homeDir: path.resolve("/home/me"),
      }),
    ).toBe(path.resolve("/home/me/trees/app/feat"));
  });

  test("rejects an empty template and unknown placeholders", () => {
    expect(() =>
      resolveWorktreeDirectoryTemplate({ template: "  ", repoRoot, worktreeSlug: "feat" }),
    ).toThrow("empty");
    expect(() =>
      resolveWorktreeDirectoryTemplate({ template: "../{slug}", repoRoot, worktreeSlug: "feat" }),
    ).toThrow("Unknown worktree directory placeholder: {slug}");
  });
});

describe("resolveDefaultWorktreePath with a template", () => {
  test("uses the template and suffixes a colliding folder", async () => {
    const temp = createTempDirSync("amble-worktree-template-", { cleanup: "manual" });
    dirs.push(temp);
    const repoRoot = path.join(temp, "app");
    mkdirSync(repoRoot);
    const options = {
      cwd: repoRoot,
      worktreeSlug: "feature-x",
      worktreeDirectory: "../{repo}-worktrees/{branch}",
    };
    const expected = path.join(temp, "app-worktrees", "feature-x");
    expect(await resolveDefaultWorktreePath(options)).toBe(expected);
    mkdirSync(expected, { recursive: true });
    expect(await resolveDefaultWorktreePath(options)).toBe(`${expected}-1`);
  });

  test("keeps the default worktrees root when no template is set", async () => {
    const temp = createTempDirSync("amble-worktree-default-", { cleanup: "manual" });
    dirs.push(temp);
    const repoRoot = path.join(temp, "app");
    mkdirSync(repoRoot);
    const resolved = await resolveDefaultWorktreePath({
      cwd: repoRoot,
      worktreeSlug: "feature-x",
      paseoHome: path.join(temp, "home"),
      worktreeDirectory: "",
    });
    expect(resolved.startsWith(path.join(temp, "home", "worktrees"))).toBe(true);
    expect(resolved.endsWith("feature-x")).toBe(true);
  });
});
