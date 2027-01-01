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
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAmbleWorktree } from "./worktree.js";

const unlinkFailure = vi.hoisted(() => ({ suffix: null as string | null }));

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    unlink: async (path: string) => {
      if (unlinkFailure.suffix && path.endsWith(unlinkFailure.suffix)) {
        throw Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" });
      }
      return actual.unlink(path);
    },
  };
});

// Junctions are a Windows feature, and only Git for Windows follows them.
describe.skipIf(process.platform !== "win32")("worktree removal with junctions", () => {
  let root: string;
  let repo: string;
  let worktree: string;

  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const sharedFile = (name: string) => join(repo, name, "keep.txt");
  const linkPath = (name: string) => join(worktree, name);
  const isLink = (path: string) => lstatSync(path).isSymbolicLink();

  function expectTargetsKept() {
    for (const name of ["shared", "other"]) {
      expect(readFileSync(sharedFile(name), "utf8")).toBe(name);
    }
  }

  function addWorktree() {
    git("worktree", "add", "--detach", worktree);
    for (const name of ["shared", "other"]) {
      symlinkSync(join(repo, name), linkPath(name), "junction");
    }
  }

  const remove = (options: Partial<Parameters<typeof deleteAmbleWorktree>[0]> = {}) =>
    deleteAmbleWorktree({
      cwd: repo,
      worktreePath: worktree,
      worktreesRoot: join(root, "worktrees"),
      paseoHome: join(root, "home"),
      teardownCwds: [],
      registryProven: true,
      ...options,
    });

  beforeEach(() => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), "worktree-links-")));
    repo = join(root, "repo");
    worktree = join(root, "worktrees", "feature");
    mkdirSync(repo);
    git("init", "-q");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "core.autocrlf", "false");
    writeFileSync(join(repo, ".gitignore"), "shared/\nother/\n");
    git("add", ".gitignore");
    git("-c", "commit.gpgsign=false", "commit", "-qm", "initial");
    for (const name of ["shared", "other"]) {
      mkdirSync(join(repo, name));
      writeFileSync(sharedFile(name), name);
    }
  });

  afterEach(() => {
    unlinkFailure.suffix = null;
    // Node removes junctions without following them.
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it.each([
    ["forced", {}],
    ["batch cleanup", { preserveUncommittedChanges: true }],
    ["clean-only", { force: false }],
    ["without a repository", { cwd: null }],
  ])("keeps shared directories on %s removal", async (_name, options) => {
    addWorktree();

    await remove(options);

    expect(existsSync(worktree)).toBe(false);
    expectTargetsKept();
  });

  it("removes nested junctions without following them", async () => {
    addWorktree();
    mkdirSync(join(worktree, "shared-parent"));
    symlinkSync(join(repo, "shared"), join(worktree, "shared-parent", "nested"), "junction");

    await remove();

    expect(existsSync(worktree)).toBe(false);
    expectTargetsKept();
  });

  it.each([{ preserveUncommittedChanges: true }, { force: false }])(
    "leaves links in place when uncommitted changes refuse removal (%o)",
    async (options) => {
      addWorktree();
      writeFileSync(join(worktree, "draft.txt"), "draft");

      await expect(remove(options)).rejects.toThrow("uncommitted changes");

      expect(isLink(linkPath("shared"))).toBe(true);
      expect(isLink(linkPath("other"))).toBe(true);
      expectTargetsKept();
    },
  );

  it.each([{ preserveUncommittedChanges: true }, { force: false }])(
    "restores links when Git itself refuses removal (%o)",
    async (options) => {
      addWorktree();
      git("worktree", "lock", worktree);

      await expect(remove(options)).rejects.toThrow("locked");

      expect(isLink(linkPath("shared"))).toBe(true);
      expect(readFileSync(join(linkPath("other"), "keep.txt"), "utf8")).toBe("other");
      expectTargetsKept();
    },
  );

  // Node reports these as plain directories, so they were missed and Git emptied the target.
  it.each([
    { name: "forced", options: {} },
    { name: "guarded", options: { preserveUncommittedChanges: true } },
    { name: "clean-only", options: { force: false } },
  ])("keeps the target of a volume-name junction ($name)", async ({ options }) => {
    // Ignored, as node_modules is, so the guarded removals reach Git too.
    writeFileSync(join(repo, ".git", "info", "exclude"), "shared\nnode_modules/\n");
    git("worktree", "add", "--detach", worktree);
    const drive = parse(root).root;
    const volume = execFileSync("mountvol", [drive, "/L"], { encoding: "utf8" }).trim();
    mkdirSync(join(worktree, "node_modules", "@scope"), { recursive: true });
    for (const [link, name] of [
      [linkPath("shared"), "shared"],
      [join(worktree, "node_modules", "@scope", "pkg"), "other"],
    ]) {
      const target = volume + join(repo, name).slice(drive.length);
      execFileSync("cmd", ["/c", "mklink", "/J", link!, target], { stdio: "pipe" });
    }

    await remove(options).catch(() => undefined);

    expectTargetsKept();
  });

  it("does not remove the worktree when a link cannot be removed", async () => {
    addWorktree();
    unlinkFailure.suffix = "shared";

    await expect(remove()).rejects.toThrow("nothing else was changed");

    expect(existsSync(join(worktree, ".git"))).toBe(true);
    expect(isLink(linkPath("shared"))).toBe(true);
    expect(isLink(linkPath("other"))).toBe(true);
    expectTargetsKept();
  });

  it("unlinks before a worktree manager runs and restores when it fails", async () => {
    addWorktree();
    const seen: boolean[] = [];

    await expect(
      remove({
        worktreeManagerPluginId: "manager",
        worktreeManagers: {
          removeWorktree: async () => {
            seen.push(existsSync(linkPath("shared")), existsSync(linkPath("other")));
            throw new Error("manager failed");
          },
        },
      }),
    ).rejects.toThrow("manager failed");

    expect(seen).toEqual([false, false]);
    expect(isLink(linkPath("shared"))).toBe(true);
    expectTargetsKept();
  });

  it("still removes a clean worktree that has a committed directory symlink", async () => {
    git("config", "core.symlinks", "true");
    mkdirSync(join(repo, "docs"));
    writeFileSync(join(repo, "docs", "a.md"), "a");
    symlinkSync("docs", join(repo, "docs-link"), "dir");
    git("add", "docs", "docs-link");
    git("-c", "commit.gpgsign=false", "commit", "-qm", "link");
    addWorktree();
    expect(isLink(linkPath("docs-link"))).toBe(true);

    await remove({ force: false });

    expect(existsSync(worktree)).toBe(false);
    expectTargetsKept();
  });
});
