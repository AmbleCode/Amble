import { afterEach, expect, test } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GitToolsService } from "./index.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  assertDeveloperSourceAccess,
  assertDeveloperHistoricalSourceAccess,
} from "../../../server/file-explorer/service.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { root: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const item of fixtures.splice(0)) {
    await item.service.dispose();
    await removeTempDir(item.root);
  }
});
async function fixture(tracking = false) {
  const root = await createTempDir("amble-refs-service-", { cleanup: "manual" });
  const cwd = path.join(root, "repo");
  await mkdir(cwd);
  const envOverlay: Record<string, string | undefined> = Object.fromEntries(
    Object.keys(process.env)
      .filter((key) =>
        /^GIT_(?:DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|CONFIG(?:$|_))/i.test(
          key,
        ),
      )
      .map((key) => [key, undefined]),
  );
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd, envOverlay })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "safe.txt"), "base\n");
  await git("add", "--", "safe.txt");
  await git("commit", "-m", "base");
  const head = (await git("rev-parse", "HEAD")).trim();
  await git("remote", "add", "origin", "https://example.invalid/repository");
  await git("update-ref", "refs/remotes/origin/main", head);
  if (tracking) await git("branch", "--set-upstream-to=refs/remotes/origin/main", "--", "main");
  let allowed = true,
    brokenMergeBase = false,
    refreshes = 0;
  const calls: string[][] = [];
  const service = new GitToolsService({
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    requiresSourcePathAdmission: async () => true,
    authorizePath: async (_id, relativePath) => {
      try {
        await assertDeveloperSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    authorizeHistoricalPath: async (_id, relativePath) => {
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    invalidate: async () => {
      refreshes++;
    },
    runGit: async (args, options) => {
      calls.push([...args]);
      if (brokenMergeBase && args.includes("merge-base"))
        throw new Error("fixture fixed command failure");
      return runGitCommand(args, options);
    },
  });
  fixtures.push({ root, service });
  const bytes = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage", "-z"),
    working: await readFile(path.join(cwd, "safe.txt")),
  });
  return {
    root,
    cwd,
    git,
    head,
    service,
    calls,
    bytes,
    deny: () => {
      allowed = false;
    },
    broken: () => {
      brokenMergeBase = true;
    },
    refreshes: () => refreshes,
  };
}

test("production Developer tracking set uses current source guards and preserves exactly staged and working bytes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "safe.txt"), "selected\n");
  await f.git("add", "--", "safe.txt");
  await writeFile(path.join(f.cwd, "safe.txt"), "working draft\n");
  const before = await f.bytes();
  const snapshot = await f.service.read("w", { kind: "snapshot" });
  const refs = await f.service.read("w", { kind: "refsDetails" });
  if (!("stateToken" in snapshot) || !("refsToken" in refs)) throw new Error("wrong read family");
  const result = await f.service.execute(
    "w",
    {
      kind: "branchTrackingSet",
      branch: "refs/heads/main",
      branchOid: f.head,
      upstream: "refs/remotes/origin/main",
      upstreamOid: f.head,
      refsToken: refs.refsToken,
    },
    snapshot.head,
    snapshot.stateToken,
  );
  expect(result.snapshot.head).toBe(f.head);
  expect(await f.bytes()).toEqual(before);
  expect(await f.git("config", "--get", "branch.main.remote")).toBe("origin\n");
  expect(f.refreshes()).toBe(1);
  expect(f.calls.some((args) => args.includes("fetch") || args.includes("push"))).toBe(false);
});

test("production tracking clear is local while config-only stale selection and wrong workspace have no effect", async () => {
  const f = await fixture(true);
  const snapshot = await f.service.read("w", { kind: "snapshot" });
  const refs = await f.service.read("w", { kind: "refsDetails" });
  if (!("stateToken" in snapshot) || !("refsToken" in refs)) throw new Error("wrong read family");
  const operation = {
    kind: "branchTrackingClear" as const,
    branch: "refs/heads/main",
    branchOid: f.head,
    refsToken: refs.refsToken,
    confirm: true as const,
  };
  await f.git("config", "branch.main.description", "configuration changed after review");
  await expect(
    f.service.execute("w", operation, snapshot.head, snapshot.stateToken),
  ).rejects.toThrow("STALE_REFS");
  expect(await f.git("config", "--get", "branch.main.remote")).toBe("origin\n");
  const fresh = await f.service.read("w", { kind: "refsDetails" });
  if (!("refsToken" in fresh)) throw new Error("wrong read family");
  const before = await f.bytes();
  await f.service.execute(
    "w",
    { ...operation, refsToken: fresh.refsToken },
    snapshot.head,
    snapshot.stateToken,
  );
  expect(await f.bytes()).toEqual(before);
  expect(
    (
      await runGitCommand(["config", "--get", "branch.main.remote"], {
        cwd: f.cwd,
        acceptExitCodes: [0, 1],
      })
    ).exitCode,
  ).toBe(1);
  const calls = f.calls.length;
  await expect(f.service.read("outside", { kind: "refsDetails" })).rejects.toThrow("DENIED");
  expect(f.calls).toHaveLength(calls);
});

test("production reflog redacts credentials and true command failures are not unrelated or empty successes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "safe.txt"), "second\n");
  await f.git("add", "--", "safe.txt");
  await f.git("commit", "-m", "second");
  await f.git(
    "update-ref",
    "-m",
    "clone: from https://user:secret@host/repository?token=private",
    "HEAD",
    f.head,
  );
  const result = await f.service.read("w", { kind: "reflogDetails", limit: 1 });
  if (!("reflogToken" in result)) throw new Error("wrong read family");
  expect(result.entries[0]?.createdAt).toMatch(/^\d{4}-/);
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(JSON.stringify(result)).not.toContain("private");
  f.broken();
  await expect(f.service.read("w", { kind: "refsDetails" })).rejects.toThrow("COMMAND_FAILED");
  f.deny();
  const calls = f.calls.length;
  await expect(f.service.read("w", { kind: "reflogDetails" })).rejects.toThrow("DENIED");
  expect(f.calls).toHaveLength(calls);
});
