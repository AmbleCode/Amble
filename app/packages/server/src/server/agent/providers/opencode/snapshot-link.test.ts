import { afterEach, describe, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  createOpenCodeSnapshotLinker,
  openCodeAccountEnv,
  openCodeDataHome,
  openCodeHomeKey,
} from "./index.js";
import { createTempDirSync, removeTempDirSync } from "../../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) removeTempDirSync(root);
});
function fixture() {
  const root = realpathSync(createTempDirSync("ocs-", { cleanup: "manual" }));
  roots.push(root);
  const project = path.join(root, "project");
  mkdirSync(project);
  const sourceEnv = openCodeAccountEnv(
    path.join(root, "cli-account-11111111-1111-4111-8111-111111111111"),
    "openai",
  );
  const targetEnv = openCodeAccountEnv(
    path.join(root, "cli-account-22222222-2222-4222-8222-222222222222"),
    "openai",
  );
  mkdirSync(openCodeDataHome(sourceEnv), { recursive: true });
  mkdirSync(openCodeDataHome(targetEnv), { recursive: true });
  const hash = createHash("sha1").update(project).digest("hex");
  const source = path.join(openCodeDataHome(sourceEnv), "snapshot", "fixtureproject", hash);
  mkdirSync(source, { recursive: true });
  const target = path.join(openCodeDataHome(targetEnv), "snapshot", "fixtureproject", hash);
  const identity = {
    session: { id: "ses_fixture", directory: project, projectID: "fixtureproject" },
    project: { id: "fixtureproject", vcs: "git" },
    worktree: project,
  };
  const input = {
    originKey: openCodeHomeKey(openCodeDataHome(sourceEnv)),
    selectedKey: openCodeHomeKey(openCodeDataHome(targetEnv)),
    sessionId: "ses_fixture",
    cwd: project,
    origin: identity,
    selected: identity,
  };
  const homes = [{ env: sourceEnv }, { env: targetEnv }];
  return {
    root,
    project,
    source,
    target,
    input,
    sourceEnv,
    targetEnv,
    homes,
    link: createOpenCodeSnapshotLinker(() => homes, root),
  };
}

describe("OpenCode project snapshot retention", () => {
  test("one persistent worktree junction supports real Git snapshot restore and cleanup", async () => {
    const f = fixture();
    const env = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: path.join(f.root, "no-global-config"),
      HOME: f.root,
      USERPROFILE: f.root,
    };
    const git = (args: string[]) =>
      execFileSync("git", ["-c", "core.longpaths=true", "-c", "core.symlinks=true", ...args], {
        env,
        encoding: "utf8",
      });
    git(["init", "--bare", "--quiet", f.source]);
    git(["--git-dir", f.source, "config", "core.longpaths", "true"]);
    git(["--git-dir", f.source, "config", "core.symlinks", "true"]);
    const file = path.join(f.project, "file.txt");
    writeFileSync(file, "before\n");
    git(["--git-dir", f.source, "--work-tree", f.project, "add", "file.txt"]);
    const tree = git(["--git-dir", f.source, "write-tree"]).trim();
    await f.link(f.input);
    expect(lstatSync(f.target).isSymbolicLink()).toBe(true);
    expect(realpathSync(f.target)).toBe(f.source);
    writeFileSync(file, "after\n");
    git(["--git-dir", f.target, "--work-tree", f.project, "checkout", tree, "--", "file.txt"]);
    expect(readFileSync(file, "utf8")).toBe("before\n");
    git(["--git-dir", f.target, "gc", "--prune=7.days"]);
    await f.link(f.input); // Reopen revalidates and reuses only the same exact link.
    expect(realpathSync(f.target)).toBe(f.source);
  });
  test("never overwrites a pre-existing native snapshot directory or mismatched junction", async () => {
    const f = fixture();
    mkdirSync(f.target, { recursive: true });
    writeFileSync(path.join(f.target, "owned"), "retained");
    await expect(f.link(f.input)).rejects.toThrow("OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE");
    expect(readFileSync(path.join(f.target, "owned"), "utf8")).toBe("retained");
    const g = fixture();
    mkdirSync(path.dirname(g.target), { recursive: true });
    symlinkSync(g.project, g.target, "junction");
    await expect(g.link(g.input)).rejects.toThrow("OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE");
    expect(realpathSync(g.target)).toBe(g.project);
  });
  test("denies unknown homes, unrelated session/project, nested worktree and service mismatch", async () => {
    const f = fixture();
    const nested = path.join(f.project, "nested");
    mkdirSync(nested);
    for (const input of [
      { ...f.input, originKey: "a".repeat(64) },
      { ...f.input, sessionId: "ses_other" },
      { ...f.input, selected: { ...f.input.selected, project: { id: "other", vcs: "git" } } },
      {
        ...f.input,
        cwd: nested,
        origin: { ...f.input.origin, session: { ...f.input.origin.session, directory: nested } },
        selected: {
          ...f.input.selected,
          session: { ...f.input.selected.session, directory: nested },
        },
      },
    ])
      await expect(f.link(input)).rejects.toThrow("OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE");
    f.homes[1]!.env.AMBLE_OPENCODE_ACCOUNT_SERVICE = "different";
    await expect(f.link(f.input)).rejects.toThrow("OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE");
  });
  test("denies escaped source/destination parents and redacts paths", async () => {
    const f = fixture();
    const outside = path.join(f.root, "outside");
    mkdirSync(outside);
    symlinkSync(outside, path.join(openCodeDataHome(f.targetEnv), "snapshot"), "junction");
    try {
      await f.link(f.input);
      throw new Error("expected rejection");
    } catch (error) {
      expect(String(error)).toContain("OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE");
      expect(String(error)).not.toContain(f.root);
    }
    const g = fixture();
    const otherRoot = fixture().root;
    await expect(createOpenCodeSnapshotLinker(() => g.homes, otherRoot)(g.input)).rejects.toThrow(
      "OPENCODE_ACCOUNT_SNAPSHOT_STORAGE_UNAVAILABLE",
    );
  });
});
