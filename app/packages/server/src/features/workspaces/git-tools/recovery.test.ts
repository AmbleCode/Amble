import { afterEach, expect, test, vi } from "vitest";
import {
  mkdtemp,
  writeFile,
  rm,
  readFile,
  chmod,
  symlink,
  rename,
  link,
  unlink,
  mkdir,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { GitToolsService, type GitToolsPorts } from "./index.js";
import type { GitToolsSnapshot, GitToolsOperation } from "@getpaseo/protocol/git-tools";
import { assertDeveloperSourceAccess } from "../../../server/file-explorer/service.js";
const roots: string[] = [];
const services = new Set<GitToolsService>();
afterEach(async () => {
  await Promise.all([...services].map((service) => service.dispose()));
  services.clear();
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});
async function fixture() {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "amble-git-tools-recovery-"));
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "--initial-branch=main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  await git("config", "tag.gpgsign", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "initial\n");
  await git("add", ".");
  await git("commit", "-m", "initial");
  const ports: GitToolsPorts = {
    authorize: async (id) => id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    canManageNetwork: async () => true,
    invalidate: vi.fn(async () => {}),
  };
  const service = new GitToolsService(ports);
  services.add(service);
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const execute = async (operation: GitToolsOperation, prior?: GitToolsSnapshot) => {
    const s = prior ?? (await snapshot());
    return service.execute("w", operation, s.head, s.stateToken);
  };
  return { cwd, git, service, ports, snapshot, execute };
}
test("commit honors project pre-commit rejection and preserves staged work", async () => {
  const f = await fixture();
  const before = await f.snapshot();
  const hook = path.join(f.cwd, ".git", "hooks", "pre-commit");
  await writeFile(hook, "#!/bin/sh\nprintf 'secret hook output' >&2\nexit 1\n");
  await chmod(hook, 0o755);
  await writeFile(path.join(f.cwd, "a.txt"), "staged\n");
  await f.execute({ kind: "stage", paths: ["a.txt"] });
  await expect(f.execute({ kind: "commit", summary: "Rejected" })).rejects.toThrow(
    "GIT_TOOLS_COMMAND_FAILED",
  );
  const after = await f.snapshot();
  expect(after.head).toBe(before.head);
  expect(after.stagedCount).toBe(1);
});
test("cherry-pick and revert apply exact intended changes", async () => {
  const f = await fixture();
  const _initial = (await f.snapshot()).head!;
  await f.git("checkout", "-b", "topic");
  await writeFile(path.join(f.cwd, "b.txt"), "topic\n");
  await f.git("add", "b.txt");
  await f.git("commit", "-m", "topic");
  const topic = (await f.snapshot()).head!;
  await f.git("checkout", "main");
  await f.execute({ kind: "cherryPick", ref: topic });
  expect(await f.git("show", "HEAD:b.txt")).toBe("topic\n");
  await f.execute({ kind: "revert", ref: "HEAD" });
  expect((await f.snapshot()).inProgress).toBeNull();
});
test("reset and stash pop apply exact intended changes", async () => {
  const f = await fixture();
  const initial = (await f.snapshot()).head!;
  await f.git("commit", "--allow-empty", "-m", "later");
  await f.execute({ kind: "reset", ref: initial, mode: "soft", confirm: true });
  expect((await f.snapshot()).head).toBe(initial);
  await writeFile(path.join(f.cwd, "a.txt"), "pop\n");
  await f.execute({ kind: "stashCreate", message: "pop" });
  const stash = (await f.snapshot()).stashes[0]!;
  await f.execute({ kind: "stashPop", index: 0, oid: stash.oid, confirm: true });
  expect((await f.snapshot()).stashes).toEqual([]);
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("pop\n");
  await f.execute({ kind: "reset", ref: initial, mode: "hard", confirm: true });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("initial\n");
});
test("rebase conflict abort and continue recover using the existing Git sequencer", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "topic");
  await writeFile(path.join(f.cwd, "a.txt"), "topic\n");
  await f.git("commit", "-am", "topic");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "a.txt"), "main\n");
  await f.git("commit", "-am", "main");
  await f.git("checkout", "topic");
  const conflict = await f.execute({ kind: "rebase", ref: "main" });
  expect(conflict.outcome).toBe("conflicts");
  expect(conflict.snapshot.inProgress).toBe("rebase");
  await expect(f.execute({ kind: "commit", summary: "Must continue" })).rejects.toThrow(
    "GIT_TOOLS_CONTINUE_REQUIRED",
  );
  await expect(f.execute({ kind: "continue", operation: "rebase" })).rejects.toThrow(
    "GIT_TOOLS_UNRESOLVED_CONFLICTS",
  );
  await f.execute({ kind: "abort", operation: "rebase", confirm: true });
  expect((await f.snapshot()).inProgress).toBeNull();
  await f.execute({ kind: "rebase", ref: "main" });
  await writeFile(path.join(f.cwd, "a.txt"), "resolved\n");
  await f.execute({ kind: "stage", paths: ["a.txt"] });
  await f.execute({ kind: "continue", operation: "rebase" });
  expect((await f.snapshot()).inProgress).toBeNull();
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("resolved\n");
});
test("existing remote credentials are omitted, while configured local fetch works", async () => {
  const f = await fixture();
  await f.git(
    "remote",
    "add",
    "credentialed",
    "https://user:secret@example.com/owner/repo.git?access_token=secret",
  );
  expect(JSON.stringify((await f.snapshot()).remotes)).not.toContain("secret");
  await f.git("remote", "remove", "credentialed");
  const bare = await mkdtemp(path.join(os.tmpdir(), "amble-git-tools-bare-"));
  roots.push(bare);
  await runGitCommand(["init", "--bare"], { cwd: bare });
  await f.git("remote", "add", "origin", bare);
  await f.git("push", "origin", "main");
  await f.execute({ kind: "fetch", remote: "origin", prune: true });
  expect((await f.snapshot()).branches.some((b) => b.remote && b.name === "origin/main")).toBe(
    true,
  );
});
test("untracked content participates in stale-state rejection", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "new.txt"), "first");
  const before = await f.snapshot();
  await writeFile(path.join(f.cwd, "new.txt"), "second");
  await expect(f.execute({ kind: "stage", paths: ["new.txt"] }, before)).rejects.toThrow(
    "GIT_TOOLS_STALE_STATE",
  );
});
test("separate sessions reject stale second mutation in the same repository", async () => {
  const f = await fixture();
  const before = await f.snapshot();
  const other = new GitToolsService(f.ports);
  services.add(other);
  const otherBefore = (await other.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const results = await Promise.allSettled([
    f.service.execute("w", { kind: "branchCreate", name: "first" }, before.head, before.stateToken),
    other.execute(
      "w",
      { kind: "branchCreate", name: "second" },
      otherBefore.head,
      otherBefore.stateToken,
    ),
  ]);
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected")).toMatchObject({
    reason: { code: "GIT_TOOLS_STALE_STATE" },
  });
});
test("untracked preview supports exact partial stage and partial unstage", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "new @@ filename.txt"), "first\nsecond\nthird\n");
  const query = { kind: "diff" as const, path: "new @@ filename.txt", side: "working" as const };
  const diff = (await f.service.read(
    "w",
    query,
  )) as import("@getpaseo/protocol/git-tools").GitToolsDiff;
  expect(diff.hunks).toHaveLength(3);
  expect(diff.text).toContain("+second");
  await f.execute({
    kind: "stageHunks",
    path: query.path,
    diffToken: diff.diffToken,
    hunkIds: [diff.hunks[0]!.id, diff.hunks[2]!.id],
  });
  expect(await f.git("show", `:${query.path}`)).toBe("first\nthird\n");
  expect(await readFile(path.join(f.cwd, query.path), "utf8")).toBe("first\nsecond\nthird\n");
  const staged = (await f.service.read("w", { ...query, side: "staged" })) as typeof diff;
  await f.execute({
    kind: "unstageHunks",
    path: query.path,
    diffToken: staged.diffToken,
    hunkIds: [staged.hunks[0]!.id],
  });
  expect(await f.git("show", `:${query.path}`)).toBe("third\n");
});
test("URL-bearing reflog subjects and SCP query credentials never reach snapshot", async () => {
  const f = await fixture();
  await f.git(
    "commit",
    "--allow-empty",
    "-m",
    "clone: from https://user:secret@example.com/r?token=secret",
  );
  await f.git("remote", "add", "origin", "git@example.com:repo.git?token=secret#secret");
  expect(JSON.stringify(await f.snapshot())).not.toContain("secret");
  const before = await f.snapshot();
  await f.git("remote", "set-url", "origin", "git@example.com:repo.git?token=different");
  const after = await f.snapshot();
  expect(after.remotes).toEqual(before.remotes);
  expect(after.stateToken).not.toBe(before.stateToken);
});
test("large unrelated change does not block selected staging, bounded preview still rejects", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "large.txt"), "x".repeat(2 * 1024 * 1024));
  await writeFile(path.join(f.cwd, "a.txt"), "small\n");
  const s = await f.snapshot();
  expect(s.files).toHaveLength(2);
  await f.execute({ kind: "stage", paths: ["a.txt"] });
  expect(await f.git("show", ":a.txt")).toBe("small\n");
  await expect(
    f.service.read("w", { kind: "diff", path: "large.txt", side: "working" }),
  ).rejects.toThrow("GIT_TOOLS_OUTPUT_LIMIT");
});
test("directory junction or symlink cannot substitute an outside file", async () => {
  const f = await fixture();
  const outside = await mkdtemp(path.join(os.tmpdir(), "amble-git-outside-"));
  roots.push(outside);
  await writeFile(path.join(outside, "secret.txt"), "private");
  await symlink(
    outside,
    path.join(f.cwd, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    f.service.read("w", { kind: "diff", path: "linked/secret.txt", side: "working" }),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
});
test.skipIf(process.platform !== "win32")(
  "Windows aliases and alternate data streams are denied",
  async () => {
    const f = await fixture();
    for (const candidatePath of ["a.txt:stream", "a.txt.", "a.txt ", "NUL", "CON.txt", "aux/file"])
      await expect(
        f.service.read("w", { kind: "diff", path: candidatePath, side: "working" }),
      ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  },
);
test("linked-worktree metadata reveals occupancy without absolute paths", async () => {
  const f = await fixture();
  const linked = path.join(f.cwd, "linked-worktree");
  await f.git("worktree", "add", "-b", "linked", linked);
  const s = await f.snapshot();
  expect(s.branches.find((b) => b.name === "linked")?.checkedOutElsewhere).toBe(true);
  expect(JSON.stringify(s.branches)).not.toContain(linked);
  const other = new GitToolsService({
    ...f.ports,
    resolveWorkspace: async () => ({ cwd: linked, repositoryRoot: f.cwd }),
  });
  services.add(other);
  const before = (await other.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  await f.execute({ kind: "branchCreate", name: "shared-ref" });
  await expect(
    other.execute("w", { kind: "branchCreate", name: "stale" }, before.head, before.stateToken),
  ).rejects.toThrow("GIT_TOOLS_STALE_STATE");
});
test("post-mutation invalidation failure does not claim a known commit failed", async () => {
  const f = await fixture();
  const service = new GitToolsService({
    ...f.ports,
    invalidate: async () => {
      throw new Error("cache failed");
    },
  });
  services.add(service);
  await writeFile(path.join(f.cwd, "a.txt"), "staged\n");
  await f.git("add", "a.txt");
  const before = (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const result = await service.execute(
    "w",
    { kind: "commit", summary: "Applied" },
    before.head,
    before.stateToken,
  );
  expect(result.outcome).toBe("completed");
  expect(result.snapshot.head).not.toBe(before.head);
  expect(await f.git("log", "-1", "--format=%s")).toContain("Applied");
});
test("external terminal changes during source capture reject an incoherent snapshot", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "changed\n");
  let changed = false;
  const service = new GitToolsService({
    ...f.ports,
    runGit: async (args, options) => {
      const result = await runGitCommand(args, options);
      if (!changed && args.includes("hash-object")) {
        changed = true;
        await writeFile(path.join(f.cwd, "a.txt"), "externally changed\n");
      }
      return result;
    },
  });
  services.add(service);
  await expect(service.read("w", { kind: "snapshot" })).rejects.toThrow(
    "GIT_TOOLS_REPOSITORY_CHANGED",
  );
});
test("known mutation with unavailable final state returns a coded unknown result", async () => {
  const f = await fixture();
  let applied = false;
  const service = new GitToolsService({
    ...f.ports,
    runGit: async (args, options) => {
      if (applied && args.includes("status")) throw new Error("read failed");
      const result = await runGitCommand(args, options);
      if (args.includes("commit")) applied = true;
      return result;
    },
  });
  services.add(service);
  await writeFile(path.join(f.cwd, "a.txt"), "staged\n");
  await f.git("add", "a.txt");
  const before = (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  await expect(
    service.execute("w", { kind: "commit", summary: "Applied" }, before.head, before.stateToken),
  ).rejects.toThrow("GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(await f.git("log", "-1", "--format=%s")).toContain("Applied");
});
test("foreign gitfile cannot choose another project's metadata", async () => {
  const f = await fixture();
  const foreign = await mkdtemp(path.join(os.tmpdir(), "amble-git-foreign-"));
  roots.push(foreign);
  await runGitCommand(["init", "--initial-branch=main"], { cwd: foreign });
  await rename(path.join(f.cwd, ".git"), path.join(f.cwd, ".saved-git"));
  await writeFile(path.join(f.cwd, ".git"), `gitdir: ${path.join(foreign, ".git")}\n`);
  await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
});
test("foreign commondir is denied while the registered metadata directory remains", async () => {
  const f = await fixture();
  const foreign = await mkdtemp(path.join(os.tmpdir(), "amble-git-common-foreign-"));
  roots.push(foreign);
  await runGitCommand(["init", "--initial-branch=main"], { cwd: foreign });
  await writeFile(path.join(f.cwd, ".git", "commondir"), path.join(foreign, ".git") + "\n");
  await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
});
test("foreign symlink metadata cannot replace registered repository authority", async () => {
  const f = await fixture();
  const foreign = await mkdtemp(path.join(os.tmpdir(), "amble-git-symlink-foreign-"));
  roots.push(foreign);
  await runGitCommand(["init", "--initial-branch=main"], { cwd: foreign });
  await rename(path.join(f.cwd, ".git"), path.join(f.cwd, ".saved-git"));
  await symlink(
    path.join(foreign, ".git"),
    path.join(f.cwd, ".git"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
});
test("Developer protected file diff, hunks and staging retain existing source policy", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "TOKEN=private\n");
  await writeFile(path.join(f.cwd, "safe.ts"), "export const safe = true;\n");
  const service = new GitToolsService({
    ...f.ports,
    canManageNetwork: async () => false,
    authorizePath: async (_id, relativePath) => {
      try {
        await assertDeveloperSourceAccess({ root: f.cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
  });
  services.add(service);
  const snapshot = (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const query = { kind: "diff" as const, path: ".env", side: "working" as const };
  await expect(service.read("w", query)).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  await expect(
    service.execute("w", { kind: "stage", paths: [".env"] }, snapshot.head, snapshot.stateToken),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  await expect(
    service.execute(
      "w",
      { kind: "stageHunks", path: ".env", hunkIds: ["a".repeat(64)], diffToken: "a".repeat(64) },
      snapshot.head,
      snapshot.stateToken,
    ),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  const result = await service.execute(
    "w",
    { kind: "stage", paths: ["safe.ts"] },
    snapshot.head,
    snapshot.stateToken,
  );
  expect(result.snapshot.stagedCount).toBe(1);
  expect(JSON.stringify(result.snapshot)).not.toContain("TOKEN=private");
});
test("stash pop conflicts keep the stash and return actual unmerged state without a sequencer", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "stashed\n");
  await f.execute({ kind: "stashCreate" });
  const stash = (await f.snapshot()).stashes[0]!;
  await writeFile(path.join(f.cwd, "a.txt"), "committed\n");
  await f.git("commit", "-am", "different");
  const result = await f.execute({ kind: "stashPop", index: 0, oid: stash.oid, confirm: true });
  expect(result.outcome).toBe("conflicts");
  expect(result.snapshot.inProgress).toBeNull();
  expect(result.snapshot.stashes).toHaveLength(1);
  expect(result.snapshot.files.some((file) => file.conflict)).toBe(true);
  expect(result.snapshot.stagedCount).toBe(0);
});
test("merge mainline uses actual parents and rejects missing/out-of-range choices", async () => {
  const f = await fixture();
  const initial = (await f.snapshot()).head!;
  await f.git("checkout", "-b", "topic");
  await writeFile(path.join(f.cwd, "b.txt"), "topic\n");
  await f.git("add", "b.txt");
  await f.git("commit", "-m", "topic");
  await f.git("checkout", "main");
  await f.git("merge", "--no-ff", "--no-edit", "topic");
  const merge = (await f.snapshot()).head!;
  await f.git("checkout", "-b", "destination", initial);
  await expect(f.execute({ kind: "cherryPick", ref: merge })).rejects.toThrow(
    "GIT_TOOLS_MAINLINE_REQUIRED",
  );
  await expect(f.execute({ kind: "cherryPick", ref: merge, mainline: 3 })).rejects.toThrow(
    "GIT_TOOLS_INVALID_MAINLINE",
  );
  await f.execute({ kind: "cherryPick", ref: merge, mainline: 1 });
  expect(await f.git("show", "HEAD:b.txt")).toBe("topic\n");
});
test("source pins bind workspace identity even when two registrations share identical Git data", async () => {
  const f = await fixture();
  const service = new GitToolsService({ ...f.ports, authorize: async () => true });
  services.add(service);
  const first = (await service.read("first", { kind: "snapshot" })) as GitToolsSnapshot;
  const second = (await service.read("second", { kind: "snapshot" })) as GitToolsSnapshot;
  expect(first.head).toBe(second.head);
  expect(first.stateToken).not.toBe(second.stateToken);
  await expect(
    service.execute(
      "second",
      { kind: "branchCreate", name: "wrong-scope" },
      first.head,
      first.stateToken,
    ),
  ).rejects.toThrow("GIT_TOOLS_STALE_STATE");
});
test.each(["refs/heads", "logs/refs", "objects"])(
  "actual repository escaping %s junction denies scoped data operations",
  async (relative) => {
    const f = await fixture(),
      foreign = await fixture();
    const target = path.join(f.cwd, ".git", relative);
    await rm(target, { recursive: true, force: true });
    await symlink(
      path.join(foreign.cwd, ".git", relative),
      target,
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
  },
);
test.each(["index", "config"])(
  "actual repository mutable %s cannot redirect through a foreign hardlink",
  async (relative) => {
    const f = await fixture(),
      foreign = await fixture();
    const target = path.join(f.cwd, ".git", relative);
    await unlink(target);
    await link(path.join(foreign.cwd, ".git", relative), target);
    await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
  },
);
test("actual repository foreign object alternates are rejected without reading their blobs", async () => {
  const f = await fixture(),
    foreign = await fixture();
  await mkdir(path.join(f.cwd, ".git", "objects", "info"), { recursive: true });
  await writeFile(
    path.join(f.cwd, ".git", "objects", "info", "alternates"),
    path.join(foreign.cwd, ".git", "objects") + "\n",
  );
  await expect(f.snapshot()).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
});
test("ambient index/object/namespace redirects do not select another repository database", async () => {
  const f = await fixture(),
    foreign = await fixture();
  await f.git("commit", "--allow-empty", "-m", "primary-only-history");
  const previous = {
    GIT_INDEX_FILE: process.env.GIT_INDEX_FILE,
    GIT_OBJECT_DIRECTORY: process.env.GIT_OBJECT_DIRECTORY,
    GIT_ALTERNATE_OBJECT_DIRECTORIES: process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES,
    GIT_NAMESPACE: process.env.GIT_NAMESPACE,
  };
  process.env.GIT_INDEX_FILE = path.join(foreign.cwd, ".git", "index");
  process.env.GIT_OBJECT_DIRECTORY = path.join(foreign.cwd, ".git", "objects");
  process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES = path.join(foreign.cwd, ".git", "objects");
  process.env.GIT_NAMESPACE = "foreign";
  try {
    const snapshot = await f.snapshot();
    expect(snapshot.head).not.toBeNull();
    expect(snapshot.branch).toBe("main");
    expect(snapshot.history[0]?.subject).toBe("primary-only-history");
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
