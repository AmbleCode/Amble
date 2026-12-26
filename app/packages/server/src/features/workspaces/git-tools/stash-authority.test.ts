import { afterEach, expect, test } from "vitest";
import { mkdir, readFile, writeFile, symlink, unlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  assertDeveloperSourceAccess,
  assertDeveloperHistoricalSourceAccess,
} from "../../../server/file-explorer/service.js";
import { GitToolsService } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const owned: { root: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const item of owned.splice(0)) {
    await item.service.dispose();
    await removeTempDir(item.root);
  }
});
async function fixture() {
  const root = await createTempDir("amble-stash-authority-", { cleanup: "manual" });
  const cwd = path.join(root, "repo");
  await mkdir(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "safe.ts"), "export const safe = 1;\n");
  await git("add", "--", "safe.ts");
  await git("commit", "-m", "initial");
  let developer = false;
  let allowed = true;
  let onHistorical: (() => Promise<void>) | undefined;
  const mutations: string[] = [];
  const service = new GitToolsService({
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    invalidate: async () => {},
    authorizePath: async (_id, relativePath) => {
      if (!developer) return true;
      try {
        await assertDeveloperSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    authorizeHistoricalPath: async (_id, relativePath) => {
      const barrier = onHistorical;
      onHistorical = undefined;
      await barrier?.();
      if (!developer) return true;
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    runGit: async (args, options) => {
      const index = args.indexOf("stash");
      if (index >= 0 && ["push", "apply", "pop", "drop"].includes(args[index + 1] ?? ""))
        mutations.push(args[index + 1]!);
      return runGitCommand(args, options);
    },
  });
  owned.push({ root, service });
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const execute = async (operation: GitToolsOperation, selected?: GitToolsSnapshot) => {
    const current = selected ?? (await snapshot());
    return service.execute("w", operation, current.head, current.stateToken);
  };
  const fingerprint = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage"),
    status: await git("status", "--porcelain=v1"),
    stash: await git("stash", "list", "--format=%H"),
  });
  return {
    root,
    cwd,
    git,
    service,
    mutations,
    snapshot,
    execute,
    fingerprint,
    developer: () => {
      developer = true;
    },
    revoke: () => {
      allowed = false;
    },
    barrier: (run: () => Promise<void>) => {
      onHistorical = run;
    },
  };
}
test("Developer tracked and renamed protected stash Create denies before any mutation", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=baseline\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "owner baseline");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=edited\n");
  await f.git("add", "--", ".env");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=working\n");
  f.developer();
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "stashCreate" })).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(await f.fingerprint()).toEqual(before);
  expect(f.mutations).toEqual([]);
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=working\n");
  await f.git("mv", "--", ".env", "renamed.ts");
  const renamed = await f.fingerprint();
  await expect(f.execute({ kind: "stashCreate" })).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(await f.fingerprint()).toEqual(renamed);
  expect(f.mutations).toEqual([]);
}, 60000);

test("Developer historical absent safe deletion is admitted while protected deletion denies", async () => {
  const f = await fixture();
  await unlink(path.join(f.cwd, "safe.ts"));
  f.developer();
  const saved = await f.execute({ kind: "stashCreate" });
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("export const safe = 1;\n");
  const stash = saved.snapshot.stashes[0]!;
  await f.execute({ kind: "stashApply", index: stash.index, oid: stash.oid });
  expect(existsSync(path.join(f.cwd, "safe.ts"))).toBe(false);
  const protectedFile = await fixture();
  await writeFile(path.join(protectedFile.cwd, ".env"), "SYNTHETIC_SECRET=baseline\n");
  await protectedFile.git("add", "--", ".env");
  await protectedFile.git("commit", "-m", "owner baseline");
  await unlink(path.join(protectedFile.cwd, ".env"));
  protectedFile.developer();
  const before = await protectedFile.fingerprint();
  await expect(protectedFile.execute({ kind: "stashCreate" })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(await protectedFile.fingerprint()).toEqual(before);
  expect(protectedFile.mutations).toEqual([]);
}, 90000);

test.each(["stashApply", "stashPop"] as const)(
  "Developer %s denies Owner untracked protected third parent without creation or ref loss",
  async (kind) => {
    const f = await fixture();
    await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=private\n");
    await writeFile(path.join(f.cwd, "safe.ts"), "export const safe = 2;\n");
    const saved = await f.execute({ kind: "stashCreate", includeUntracked: true });
    expect(existsSync(path.join(f.cwd, ".env"))).toBe(false);
    const selected = saved.snapshot.stashes[0]!;
    expect(
      (await f.git("show", "--no-patch", "--format=%P", selected.oid)).trim().split(" "),
    ).toHaveLength(3);
    f.developer();
    const before = await f.fingerprint();
    const mutations = f.mutations.length;
    const operation: GitToolsOperation =
      kind === "stashPop"
        ? { kind, index: selected.index, oid: selected.oid, confirm: true }
        : { kind, index: selected.index, oid: selected.oid };
    const result = await f.execute(operation).then(
      () => "UNEXPECTED_SUCCESS",
      (error) => String(error.message),
    );
    expect(result).toBe("GIT_TOOLS_PATH_DENIED");
    expect(result).not.toContain("SYNTHETIC_SECRET");
    expect(f.mutations).toHaveLength(mutations);
    expect(await f.fingerprint()).toEqual(before);
    expect(existsSync(path.join(f.cwd, ".env"))).toBe(false);
  },
  60000,
);

test("Developer safe stash keeps unrelated protected untracked data and Owner protected workflow remains reachable", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=untracked\n");
  await writeFile(path.join(f.cwd, "safe.ts"), "export const safe = 2;\n");
  f.developer();
  const saved = await f.execute({ kind: "stashCreate" });
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=untracked\n");
  const selected = saved.snapshot.stashes[0]!;
  const popped = await f.execute({
    kind: "stashPop",
    index: selected.index,
    oid: selected.oid,
    confirm: true,
  });
  expect(popped.outcome).toBe("completed");
  expect(popped.snapshot.stashes).toHaveLength(0);
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("export const safe = 2;\n");
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=untracked\n");
  const owner = await fixture();
  await writeFile(path.join(owner.cwd, ".env"), "SYNTHETIC_SECRET=owner\n");
  const ownerSaved = await owner.execute({ kind: "stashCreate", includeUntracked: true });
  const stash = ownerSaved.snapshot.stashes[0]!;
  await owner.execute({ kind: "stashPop", index: stash.index, oid: stash.oid, confirm: true });
  expect(await readFile(path.join(owner.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=owner\n");
}, 90000);

test("Developer untracked Create and alias restore deny; authority and index movement are rechecked before dispatch", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=untracked\n");
  f.developer();
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "stashCreate", includeUntracked: true })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(await f.fingerprint()).toEqual(before);
  expect(f.mutations).toEqual([]);
  const moving = await fixture();
  await writeFile(path.join(moving.cwd, "safe.ts"), "export const safe = 3;\n");
  const saved = await moving.execute({ kind: "stashCreate" });
  const stash = saved.snapshot.stashes[0]!;
  await writeFile(path.join(moving.cwd, "safe.ts"), "export const safe = 4;\n");
  const insertedOid = (await moving.git("stash", "create", "inserted")).trim();
  expect(insertedOid).not.toBe(stash.oid);
  await moving.git("checkout", "--", "safe.ts");
  moving.developer();
  const count = moving.mutations.length;
  moving.barrier(async () => {
    await moving.git("stash", "store", "-m", "inserted", insertedOid);
  });
  await expect(
    moving.execute({ kind: "stashApply", index: stash.index, oid: stash.oid }, saved.snapshot),
  ).rejects.toThrow("GIT_TOOLS_STALE_STATE");
  expect(moving.mutations).toHaveLength(count);
  const current = await moving.snapshot();
  const movedStash = current.stashes.find((entry) => entry.oid === stash.oid)!;
  moving.barrier(async () => moving.revoke());
  await expect(
    moving.execute({ kind: "stashApply", index: movedStash.index, oid: stash.oid }, current),
  ).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(moving.mutations).toHaveLength(count);
  const alias = await fixture();
  await mkdir(path.join(alias.cwd, "nested"));
  await writeFile(path.join(alias.cwd, "nested", "safe.ts"), "safe\n");
  const aliasSaved = await alias.execute({ kind: "stashCreate", includeUntracked: true });
  const foreign = path.join(alias.root, "foreign");
  await mkdir(foreign);
  await writeFile(path.join(foreign, "safe.ts"), "foreign unchanged\n");
  await symlink(
    foreign,
    path.join(alias.cwd, "nested"),
    process.platform === "win32" ? "junction" : "dir",
  );
  alias.developer();
  const aliasCount = alias.mutations.length;
  const entry = aliasSaved.snapshot.stashes[0]!;
  await expect(
    alias.execute({ kind: "stashApply", index: entry.index, oid: entry.oid }),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(alias.mutations).toHaveLength(aliasCount);
  expect(await readFile(path.join(foreign, "safe.ts"), "utf8")).toBe("foreign unchanged\n");
}, 120000);
