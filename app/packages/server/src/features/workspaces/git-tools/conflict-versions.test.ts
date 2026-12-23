import { afterEach, expect, test } from "vitest";
import { writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { assertDeveloperHistoricalSourceAccess } from "../../../server/file-explorer/service.js";
import { ConflictVersions, type ConflictContext } from "./conflict-versions.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const cwd = await createTempDir("amble-conflict-versions-", { cleanup: "manual" });
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "a.txt"), "base\n");
  await git("add", ".");
  await git("commit", "-m", "base");
  await git("checkout", "-b", "incoming");
  await writeFile(path.join(cwd, "a.txt"), "incoming\n");
  await git("commit", "-am", "incoming");
  await git("checkout", "main");
  await writeFile(path.join(cwd, "a.txt"), "current\n");
  await git("commit", "-am", "current");
  await git("merge", "incoming").catch(() => {});
  let allowed = true;
  const context: ConflictContext = {
    workspaceId: "w",
    cwd,
    stateToken: "a".repeat(64),
    operation: "merge",
  };
  const versions = new ConflictVersions({
    maxBytes: 1048576,
    authorize: async (ctx, p) => {
      if (!allowed || ctx.workspaceId !== "w" || ctx.cwd !== cwd)
        throw new Error("GIT_TOOLS_DENIED");
      await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath: p });
    },
    git: async (_ctx, args, maxBytes) =>
      (await runGitCommand(args, { cwd, maxOutputBytes: maxBytes })).stdout,
  });
  return {
    cwd,
    git,
    versions,
    context,
    deny: () => {
      allowed = false;
    },
  };
}
test("actual index stages show exact base/ours/theirs and selecting version leaves index unresolved", async () => {
  const f = await fixture();
  const current = await f.versions.read(f.context, "a.txt");
  expect(current.versions.map((version) => version.text)).toEqual([
    "base\n",
    "current\n",
    "incoming\n",
  ]);
  const index = await f.git("ls-files", "--unmerged", "-z");
  await f.versions.use(f.context, {
    kind: "conflictUseVersion",
    path: "a.txt",
    conflictToken: current.conflictToken,
    versionId: current.versions[2]!.versionId,
    expectedFileRevision: current.fileRevision,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("incoming\n");
  expect(await f.git("ls-files", "--unmerged", "-z")).toBe(index);
  await expect(
    f.versions.use(f.context, {
      kind: "conflictUseVersion",
      path: "a.txt",
      conflictToken: current.conflictToken,
      versionId: current.versions[0]!.versionId,
      expectedFileRevision: current.fileRevision,
      confirm: true,
    }),
  ).rejects.toThrow("STALE_CONFLICT");
}, 30000);
test("actual absent version deletes regular working file with revision but does not stage deletion", async () => {
  const f = await fixture();
  await f.git("merge", "--abort");
  await f.git("checkout", "incoming");
  await f.git("rm", "a.txt");
  await f.git("commit", "-m", "delete");
  await f.git("checkout", "main");
  await f.git("merge", "incoming").catch(() => {});
  const current = await f.versions.read(f.context, "a.txt");
  expect(current.versions[2]!.kind).toBe("absent");
  const index = await f.git("ls-files", "--unmerged", "-z");
  await f.versions.use(f.context, {
    kind: "conflictUseVersion",
    path: "a.txt",
    conflictToken: current.conflictToken,
    versionId: current.versions[2]!.versionId,
    expectedFileRevision: current.fileRevision,
    confirm: true,
  });
  await expect(readFile(path.join(f.cwd, "a.txt"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await f.git("ls-files", "--unmerged", "-z")).toBe(index);
  const missing = await f.versions.read(f.context, "a.txt");
  expect(missing.fileRevision).toBeNull();
  await f.versions.use(f.context, {
    kind: "conflictUseVersion",
    path: "a.txt",
    conflictToken: missing.conflictToken,
    versionId: missing.versions[1]!.versionId,
    expectedFileRevision: null,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("current\n");
}, 30000);
test("source exclusions, traversal, foreign workspace and revoked grants deny before version content", async () => {
  const f = await fixture();
  for (const p of [".env", "../../a.txt", "a.txt:stream"])
    await expect(f.versions.read(f.context, p)).rejects.toThrow();
  await expect(f.versions.read({ ...f.context, workspaceId: "foreign" }, "a.txt")).rejects.toThrow(
    "DENIED",
  );
  const current = await f.versions.read(f.context, "a.txt");
  await unlink(path.join(f.cwd, "a.txt"));
  await writeFile(path.join(f.cwd, "a.txt"), "changed\n");
  f.deny();
  await expect(
    f.versions.use(f.context, {
      kind: "conflictUseVersion",
      path: "a.txt",
      conflictToken: current.conflictToken,
      versionId: current.versions[1]!.versionId,
      expectedFileRevision: current.fileRevision,
      confirm: true,
    }),
  ).rejects.toThrow("DENIED");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("changed\n");
}, 30000);
