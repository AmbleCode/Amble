import { execFileSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runGit } from "../features/agent-session/bots/checkpoints/git.js";
import { runCommitOp } from "../features/workspaces/git-history/git-tree.js";
import { discardChanges } from "./checkout-git.js";
import { runGitCommand } from "./run-git-command.js";
import { gitCommandWritesWorkingTree } from "./worktree-links.js";

const commands = (...lines: string[]) =>
  lines.map((command) => ({ command, args: command.split(" ") }));

// Junctions are a Windows feature, and only Git for Windows follows them.
describe.skipIf(process.platform !== "win32")("Git writes and junctions", () => {
  let root: string;
  let repo: string;
  let outside: string;

  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8" });
  const run = (...args: string[]) => runGitCommand(args, { cwd: repo });
  /** For commands that may refuse; only what happens to the files matters. */
  const attempt = (...args: string[]) => run(...args).catch(() => undefined);
  const write = (path: string, content: string) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  };
  const commit = (message: string) => {
    git("add", "-A");
    git("-c", "commit.gpgsign=false", "commit", "-qm", message);
  };
  const isLink = (name: string) =>
    lstatSync(join(repo, name), { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
  const link = (name = "d") => symlinkSync(outside, join(repo, name), "junction");

  function expectTargetKept() {
    expect(readdirSync(outside).sort()).toEqual(["a.txt", "keep.txt"]);
    for (const name of ["a.txt", "keep.txt"]) {
      expect(readFileSync(join(outside, name), "utf8")).toBe("outside");
    }
  }

  beforeEach(() => {
    root = realpathSync.native(mkdtempSync(join(tmpdir(), "git-links-")));
    repo = join(root, "repo");
    outside = join(root, "outside");
    write(join(outside, "a.txt"), "outside");
    write(join(outside, "keep.txt"), "outside");
    mkdirSync(repo);
    git("init", "-q", "-b", "main");
    git("config", "user.email", "test@example.com");
    git("config", "user.name", "Test");
    git("config", "core.autocrlf", "false");
    write(join(repo, "base.txt"), "base");
    commit("initial");
  });

  afterEach(() => {
    // Node removes junctions without following them.
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  describe("discarding changes", () => {
    it.each(["d", "d/", "."])("removes only the link when discarding %s", async (path) => {
      link();

      await discardChanges(repo, [path]);

      expect(isLink("d")).toBe(false);
      expectTargetKept();
    });

    it.each(["d/a.txt", "d/keep.txt"])("refuses %s, which is inside a link", async (path) => {
      link();
      write(join(repo, "base.txt"), "changed");

      await expect(discardChanges(repo, ["base.txt", path])).rejects.toThrow("inside the link d");

      expect(isLink("d")).toBe(true);
      expect(readFileSync(join(repo, "base.txt"), "utf8")).toBe("changed");
      expectTargetKept();
    });

    it("removes a link nested in a discarded directory", async () => {
      write(join(repo, "new", "file.txt"), "new");
      link("new/shared");

      await discardChanges(repo, ["new"]);

      expect(lstatSync(join(repo, "new"), { throwIfNoEntry: false })).toBeUndefined();
      expectTargetKept();
    });

    it("keeps an ignored link in a discarded directory", async () => {
      write(join(repo, ".gitignore"), "shared\n");
      commit("ignore");
      write(join(repo, "new", "file.txt"), "new");
      link("new/shared");

      await discardChanges(repo, ["new"]);

      expect(isLink("new/shared")).toBe(true);
      expectTargetKept();
    });

    it("restores a tracked directory that was replaced by a link", async () => {
      write(join(repo, "d", "a.txt"), "committed");
      commit("tracked");
      rmSync(join(repo, "d"), { recursive: true });
      link();

      await discardChanges(repo, ["d"]);

      expect(isLink("d")).toBe(false);
      expect(readFileSync(join(repo, "d", "a.txt"), "utf8")).toBe("committed");
      expectTargetKept();
    });
  });

  describe("other commands", () => {
    function replaceTrackedDirectory() {
      write(join(repo, "d", "a.txt"), "committed");
      commit("tracked");
      git("checkout", "-qb", "without");
      git("rm", "-qr", "d");
      commit("remove");
      git("checkout", "-q", "main");
      rmSync(join(repo, "d"), { recursive: true });
      link();
    }

    it.each(
      commands(
        "clean -fd",
        "checkout -- .",
        "checkout -f without",
        "restore --worktree -- .",
        "reset --hard",
        "stash push",
        "stash push --include-untracked",
        "read-tree --reset -u without",
        "checkout-index -f -a",
        "rm -rf -- d",
      ),
    )("keeps the target of a link over tracked files: $command", async ({ args }) => {
      replaceTrackedDirectory();

      await run(...args);

      expectTargetKept();
    });

    it("refuses to move a file out through a link", async () => {
      replaceTrackedDirectory();

      await expect(run("mv", "--", "d/a.txt", "moved.txt")).rejects.toThrow("inside the link d");

      expectTargetKept();
    });

    it("moves a directory together with the link inside it", async () => {
      write(join(repo, "dir", "file.txt"), "file");
      commit("dir");
      link("dir/shared");

      await run("mv", "--", "dir", "renamed");

      expect(isLink("renamed/shared")).toBe(true);
      expectTargetKept();
    });

    it.each(commands("merge has", "reset --hard has", "checkout has", "pull . has"))(
      "keeps the target of an ignored link on $command",
      async ({ args }) => {
        write(join(repo, ".gitignore"), "d\n");
        commit("ignore");
        git("checkout", "-qb", "has");
        write(join(repo, "d", "a.txt"), "theirs");
        git("add", "-f", "d/a.txt");
        commit("theirs");
        git("checkout", "-q", "main");
        rmSync(join(repo, "d"), { recursive: true, force: true });
        link();

        await run(...args);

        expect(readFileSync(join(repo, "d", "a.txt"), "utf8")).toBe("theirs");
        expectTargetKept();
      },
    );

    it("keeps the target of a link on a git history reset", async () => {
      replaceTrackedDirectory();
      const hash = git("rev-parse", "HEAD").trim();

      const result = await runCommitOp({ directory: repo, op: "reset", mode: "hard", hash });

      expect(result.error).toBeFalsy();
      expectTargetKept();
    });

    it("keeps the target when popping stashed untracked files", async () => {
      write(join(repo, "d", "new.txt"), "new");
      git("stash", "push", "--include-untracked");
      link();

      await attempt("stash", "pop");

      expectTargetKept();
    });

    it("keeps the target when an untracked file is stashed by path", async () => {
      link();

      await attempt("stash", "push", "--include-untracked", "--", "d/a.txt");

      expectTargetKept();
    });

    it("puts an unrelated link back, also when Git fails", async () => {
      link();
      git("branch", "other");

      await run("checkout", "other");
      await expect(run("checkout", "missing")).rejects.toThrow("missing");

      expect(isLink("d")).toBe(true);
      expectTargetKept();
    });

    it("keeps links whole while commands overlap", async () => {
      replaceTrackedDirectory();
      rmSync(join(repo, "d"));
      git("checkout", "--", "d");
      link("shared");

      const reset = () => run("reset", "--hard");

      await Promise.all([reset(), reset(), reset(), reset(), reset(), reset()]);

      expect(isLink("shared")).toBe(true);
      expectTargetKept();
    });

    it("keeps the target when a shadow repository restores a folder without .git", async () => {
      const work = join(root, "work");
      const gitDir = join(root, "shadow");
      write(join(work, "d", "a.txt"), "saved");
      mkdirSync(gitDir);
      const options = { gitDir, workTree: work, cwd: gitDir };
      await runGit(["init", "--quiet"], { gitDir, cwd: gitDir });
      await runGit(["config", "core.bare", "false"], { gitDir, cwd: gitDir });
      await runGit(["add", "-A"], options);
      await runGit(["-c", "user.name=t", "-c", "user.email=t@e", "commit", "-qm", "c"], options);
      rmSync(join(work, "d"), { recursive: true });
      symlinkSync(outside, join(work, "d"), "junction");
      symlinkSync(outside, join(work, "unrelated"), "junction");

      await runGit(["reset", "--hard", "--quiet", "HEAD"], options);

      expect(lstatSync(join(work, "unrelated")).isSymbolicLink()).toBe(true);
      expectTargetKept();
    });
  });
});

describe("gitCommandWritesWorkingTree", () => {
  it.each([
    "clean -fd -q -- a",
    "--literal-pathspecs checkout -q -- a",
    "-c core.editor=true rebase --continue",
    "--git-dir g --work-tree w read-tree --reset -u x",
    "reset --hard",
    "restore --worktree -- a",
    "stash",
    "stash pop stash@{0}",
    "submodule update --init",
    "apply -",
  ])("guards %s", (command) => {
    expect(gitCommandWritesWorkingTree(command.split(" "))).toBe(true);
  });

  it.each([
    "status --porcelain",
    "clean -fdn",
    "reset -q HEAD -- a",
    "restore --staged -- a",
    "rm --cached -r -- a",
    "stash list",
    "apply --cached -",
    "read-tree --empty",
    "worktree remove a",
    "merge-base a b",
  ])("leaves %s alone", (command) => {
    expect(gitCommandWritesWorkingTree(command.split(" "))).toBe(false);
  });
});
