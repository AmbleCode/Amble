import { afterEach, expect, test } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  RepositoryReads,
  type RepositoryReadContext,
  type RepositoryReadPorts,
} from "./repository-reads.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const cwd of roots.splice(0)) await removeTempDir(cwd);
});
async function fixture() {
  const cwd = await createTempDir("amble-history-", { cleanup: "manual" });
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  const commit = async (message: string) => {
    await git("add", "--all");
    await git("-c", "commit.gpgsign=false", "commit", "-m", message);
  };
  await writeFile(path.join(cwd, "a.txt"), "first\nsecond\n");
  await commit("initial");
  const initial = (await git("rev-parse", "HEAD")).trim();
  await writeFile(path.join(cwd, "a.txt"), "first\nchanged\n");
  await commit("second");
  await writeFile(path.join(cwd, "other.txt"), "other\n");
  await commit("third");
  const context: RepositoryReadContext = { workspaceId: "w", cwd, sourceGeneration: "g1" };
  let allowed = true;
  let pathAllowed = true;
  let commands = 0;
  const ports: RepositoryReadPorts = {
    authorize: async (ctx) => allowed && ctx.workspaceId === "w" && ctx.sourceGeneration === "g1",
    authorizePath: async (_ctx, p) => pathAllowed && p !== ".env",
    withRepositoryRead: async (_ctx, read) => read(),
    git: async (ctx, args, maxOutputBytes) => {
      commands++;
      return (await runGitCommand(args, { cwd: ctx.cwd, maxOutputBytes })).stdout;
    },
  };
  return {
    cwd,
    git,
    commit,
    initial,
    context,
    ports,
    reads: new RepositoryReads(ports),
    deny: () => {
      allowed = false;
    },
    denyPaths: () => {
      pathAllowed = false;
    },
    commands: () => commands,
  };
}
test("history pages immutable OIDs with parents, path filtering and no invented classification", async () => {
  const f = await fixture();
  const first = await f.reads.history(f.context, { limit: 1 });
  expect(first.entries.map((e) => e.subject)).toEqual(["third"]);
  expect(first.entries[0]!.parents).toHaveLength(1);
  expect(first.entries[0]!.isOnRemote).toBeUndefined();
  const second = await f.reads.history(f.context, { limit: 1, cursor: first.nextCursor });
  expect(second.entries.map((e) => e.subject)).toEqual(["second"]);
  const file = await f.reads.history(f.context, { path: "a.txt" });
  expect(file.entries.map((e) => e.subject)).toEqual(["second", "initial"]);
  expect(file.renameFollowing).toBe("not-followed");
});
test("private cursors reject other workspace/generation/path/ref and tampering", async () => {
  const f = await fixture();
  const first = await f.reads.history(f.context, { limit: 1 });
  await expect(
    f.reads.history(
      { ...f.context, workspaceId: "foreign" },
      { limit: 1, cursor: first.nextCursor },
    ),
  ).rejects.toThrow("DENIED");
  await expect(
    f.reads.history(f.context, { limit: 1, path: "a.txt", cursor: first.nextCursor }),
  ).rejects.toThrow("STALE_CURSOR");
  await expect(
    f.reads.history(f.context, { limit: 1, ref: f.initial, cursor: first.nextCursor }),
  ).rejects.toThrow("STALE_CURSOR");
  await expect(
    f.reads.history(f.context, { limit: 1, cursor: first.nextCursor + "x" }),
  ).rejects.toThrow("STALE_CURSOR");
  await expect(
    f.reads.history(
      { ...f.context, sourceGeneration: "retired" },
      { limit: 1, cursor: first.nextCursor },
    ),
  ).rejects.toThrow("DENIED");
});
test("blame returns pinned OIDs and requested original/final source lines", async () => {
  const f = await fixture();
  const result = await f.reads.blame(f.context, { path: "a.txt", startLine: 2, count: 1 });
  expect(result.lines).toMatchObject([
    { line: 2, originalLine: 2, text: "changed", authorName: "Test" },
  ]);
  expect(result.lines[0]!.oid).not.toBe(f.initial);
  await expect(f.reads.blame(f.context, { path: "a.txt", count: 201 })).rejects.toThrow(
    "INVALID_PAGE",
  );
});
test("three-dot comparison uses actual merge base and paged approved paths", async () => {
  const f = await fixture();
  await f.git("branch", "base", f.initial);
  const page = await f.reads.compare(f.context, { base: "base", head: "main", limit: 1 });
  expect(page.mergeBaseOid).toBe(f.initial);
  expect(page.files).toEqual([{ path: "a.txt", status: "M" }]);
  const next = await f.reads.compare(f.context, {
    base: "base",
    head: "main",
    limit: 1,
    cursor: page.nextCursor,
  });
  expect(next.files).toEqual([{ path: "other.txt", status: "A" }]);
  const diff = await f.reads.compareDiff(f.context, { base: "base", head: "main", path: "a.txt" });
  expect(diff.text).toContain("-second");
  expect(diff.text).toContain("+changed");
  expect(diff.file).toMatchObject({ path: "a.txt", additions: 1, deletions: 1 });
  expect(diff.file?.hunks.flatMap((h) => h.lines)).toContainEqual(
    expect.objectContaining({ type: "add", content: "changed" }),
  );
});
test("path/ref/page denial precedes launch and authority is rechecked after output", async () => {
  const f = await fixture();
  const before = f.commands();
  await expect(f.reads.blame(f.context, { path: "../../a.txt", count: 1 })).rejects.toThrow(
    "PATH_DENIED",
  );
  await expect(f.reads.history(f.context, { ref: "--evil" })).rejects.toThrow("INVALID_REF");
  await expect(f.reads.history(f.context, { limit: 101 })).rejects.toThrow("INVALID_PAGE");
  expect(f.commands()).toBe(before);
  const original = f.ports.git;
  f.ports.git = async (...args) => {
    const result = await original(...args);
    if (args[1].includes("blame")) f.denyPaths();
    return result;
  };
  await expect(f.reads.blame(f.context, { path: "a.txt", count: 1 })).rejects.toThrow(
    "PATH_DENIED",
  );
});

test("single-path rename following crosses page boundaries without duplicate commits", async () => {
  const f = await fixture();
  await f.git("mv", "--", "a.txt", "renamed.txt");
  await f.commit("rename");
  const subjects: string[] = [];
  const oids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await f.reads.history(f.context, {
      path: "renamed.txt",
      followRenames: true,
      limit: 1,
      cursor,
    });
    expect(page.renameFollowing).toBe("followed");
    subjects.push(...page.entries.map((e) => e.subject));
    oids.push(...page.entries.map((e) => e.oid));
    cursor = page.nextCursor;
    expect(subjects.length).toBeLessThanOrEqual(3);
  } while (cursor);
  expect(subjects).toEqual(["rename", "second", "initial"]);
  expect(new Set(oids).size).toBe(oids.length);
  const ordinary = await f.reads.history(f.context, { path: "renamed.txt" });
  expect(ordinary.entries.map((e) => e.subject)).toEqual(["rename"]);
  expect(ordinary.renameFollowing).toBe("not-followed");
  await expect(f.reads.history(f.context, { followRenames: true })).rejects.toThrow(
    "SINGLE_PATH_REQUIRED",
  );
});

test("comparison rename metadata checks both source names before delivery", async () => {
  const f = await fixture();
  const base = (await f.git("rev-parse", "HEAD")).trim();
  await f.git("mv", "--", "a.txt", "renamed.txt");
  await f.commit("rename");
  const page = await f.reads.compare(f.context, { base, head: "HEAD" });
  expect(page.files).toEqual([{ path: "renamed.txt", originalPath: "a.txt", status: "R" }]);
  f.ports.authorizePath = async (_ctx, p) => p !== "a.txt";
  await expect(f.reads.compare(f.context, { base, head: "HEAD" })).rejects.toThrow("PATH_DENIED");
});
