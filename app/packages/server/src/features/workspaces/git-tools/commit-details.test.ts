import { afterEach, expect, test } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { CommitDetails } from "./commit-details.js";
import type { RepositoryReadPorts } from "./repository-reads.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const cwd of roots.splice(0)) await removeTempDir(cwd);
});
async function fixture() {
  const cwd = await createTempDir("amble-commit-details-", { cleanup: "manual" });
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "root\n");
  await writeFile(path.join(cwd, "binary.bin"), Buffer.from([0, 1, 255]));
  const commit = async (message: string) => {
    await git("add", "--all");
    await git("commit", "-m", message);
    return (await git("rev-parse", "HEAD")).trim();
  };
  const root = await commit("root");
  const context = { workspaceId: "w", cwd, sourceGeneration: "g" };
  let allowed = true;
  let pathsAllowed = true;
  const ports: RepositoryReadPorts = {
    authorize: async (c) => allowed && c.workspaceId === "w",
    authorizePath: async (_c, p) => pathsAllowed && p !== ".env",
    withRepositoryRead: async (_c, read) => read(),
    git: async (c, args, maxOutputBytes) =>
      (await runGitCommand(args, { cwd: c.cwd, maxOutputBytes })).stdout,
  };
  return {
    cwd,
    git,
    commit,
    root,
    context,
    ports,
    details: new CommitDetails(ports),
    denyPaths: () => {
      pathsAllowed = false;
    },
  };
}
test("root commit uses actual --root files/statistics and immutable unified text", async () => {
  const f = await fixture();
  const list = await f.details.list(f.context, { oid: f.root });
  expect(list).toMatchObject({
    oid: f.root,
    parents: [],
    parentOid: null,
    parentIndex: null,
    comparison: "root",
  });
  expect(list.files).toEqual([
    { path: "a.txt", status: "A", additions: 1, deletions: 0, binary: false },
    { path: "binary.bin", status: "A", additions: null, deletions: null, binary: true },
  ]);
  const diff = await f.details.diff(f.context, { oid: f.root, path: "a.txt" });
  expect(diff.text).toContain("+root");
  expect(diff.file).toMatchObject({
    path: "a.txt",
    isNew: true,
    additions: 1,
    hunks: [{ newStart: 1 }],
  });
  expect((await f.details.diff(f.context, { oid: f.root, path: "binary.bin" })).file?.status).toBe(
    "binary",
  );
  await expect(f.details.list(f.context, { oid: f.root, parent: 1 })).rejects.toThrow(
    "INVALID_PARENT",
  );
});
test("selected older commit outside bounded history still supplies its real files", async () => {
  const f = await fixture();
  let input = "";
  for (let i = 1; i <= 105; i++) {
    const message = `later ${i}`;
    input += `commit refs/heads/main\nmark :${i}\ncommitter Test <test@example.com> ${1700000000 + i} +0000\ndata ${Buffer.byteLength(message)}\n${message}\nfrom ${i === 1 ? f.root : ":" + (i - 1)}\n\n`;
  }
  await runGitCommand(["fast-import", "--quiet"], { cwd: f.cwd, input });
  expect(await f.git("log", "-100", "--format=%H")).not.toContain(f.root);
  const list = await f.details.list(f.context, { oid: f.root });
  expect(list.files.map((file) => file.path)).toEqual(["a.txt", "binary.bin"]);
});
test("ordinary rename statistics and merge actual selected parents are explicit", async () => {
  const f = await fixture();
  await f.git("mv", "--", "a.txt", "renamed.txt");
  const renamed = await f.commit("rename");
  expect((await f.details.list(f.context, { oid: renamed })).files).toEqual([
    {
      path: "renamed.txt",
      originalPath: "a.txt",
      status: "R",
      additions: 0,
      deletions: 0,
      binary: false,
    },
  ]);
  await f.git("checkout", "-b", "side");
  await writeFile(path.join(f.cwd, "side.txt"), "side\n");
  await f.commit("side");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "main.txt"), "main\n");
  await f.commit("main");
  await f.git("merge", "--no-edit", "side");
  const merge = (await f.git("rev-parse", "HEAD")).trim();
  const first = await f.details.list(f.context, { oid: merge });
  expect(first.comparison).toBe("first-parent");
  expect(first.parents).toHaveLength(2);
  expect(first.files.map((file) => file.path)).toEqual(["side.txt"]);
  const second = await f.details.list(f.context, { oid: merge, parent: 2 });
  expect(second.comparison).toBe("selected-parent");
  expect(second.parentOid).toBe(second.parents[1]);
  expect(second.files.map((file) => file.path)).toEqual(["main.txt"]);
  const secondDiff = await f.details.diff(f.context, { oid: merge, parent: 2, path: "main.txt" });
  expect(secondDiff.parentOid).toBe(second.parents[1]);
  expect(secondDiff.file).toMatchObject({ path: "main.txt", isNew: true, additions: 1 });
  await expect(
    f.details.diff(f.context, { oid: merge, parent: 3, path: "main.txt" }),
  ).rejects.toThrow("INVALID_PARENT");
});
test("commit source policy denies paths before content and rechecks after diff IO", async () => {
  const f = await fixture();
  let contentReads = 0;
  const original = f.ports.git;
  f.ports.git = async (...args) => {
    const output = await original(...args);
    if (args[1].includes("--patch")) {
      contentReads++;
      f.denyPaths();
    }
    return output;
  };
  await expect(f.details.diff(f.context, { oid: f.root, path: ".env" })).rejects.toThrow(
    "PATH_DENIED",
  );
  expect(contentReads).toBe(0);
  await expect(f.details.diff(f.context, { oid: f.root, path: "a.txt" })).rejects.toThrow(
    "PATH_DENIED",
  );
  expect(contentReads).toBe(1);
});
