import { afterEach, expect, test } from "vitest";
import { writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { assertDeveloperHistoricalSourceAccess } from "../../../server/file-explorer/service.js";
import { StashDetails, type StashReadPorts } from "./stash-details.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const cwd of roots.splice(0)) await removeTempDir(cwd);
});
async function fixture(includeUntracked = true) {
  const cwd = await createTempDir("amble-stash-detail-", { cleanup: "manual" });
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "safe.ts"), "base\n");
  await git("add", "--", "safe.ts");
  await git("commit", "-m", "base");
  await writeFile(path.join(cwd, "safe.ts"), "index\n");
  await git("add", "--", "safe.ts");
  await writeFile(path.join(cwd, "safe.ts"), "working\n");
  if (includeUntracked) await writeFile(path.join(cwd, "note.ts"), "untracked\n");
  await git(
    "stash",
    "push",
    ...(includeUntracked ? ["--include-untracked"] : []),
    "--message",
    "exact components",
  );
  const oid = (await git("rev-parse", "refs/stash")).trim();
  let allowed = true,
    restricted = false;
  const queries: string[][] = [];
  const ports: StashReadPorts = {
    authorize: async (c) => allowed && c.cwd === cwd && c.workspaceId === "w",
    authorizePath: async (_c, relativePath) => {
      if (!restricted) return true;
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    withRepositoryRead: async (_c, read) => read(),
    git: async (c, args, maxOutputBytes) => {
      queries.push(args);
      return (await runGitCommand(args, { cwd: c.cwd, maxOutputBytes })).stdout;
    },
    sanitizeMetadata: (value) => value.replace(/https?:\/\/[^\s]+/g, "[remote]"),
  };
  const context = { workspaceId: "w", cwd, sourceGeneration: "g" };
  return {
    cwd,
    git,
    oid,
    ports,
    context,
    queries,
    details: new StashDetails(ports),
    developer: () => {
      restricted = true;
    },
    deny: () => {
      allowed = false;
    },
  };
}
test("immutable stash components carry actual parent bases and canonical parsed diffs without changing index or worktree", async () => {
  const f = await fixture();
  const before = {
    head: await f.git("rev-parse", "HEAD"),
    index: await f.git("ls-files", "--stage"),
    file: await readFile(path.join(f.cwd, "safe.ts")),
  };
  const result = await f.details.details(f.context, { oid: f.oid });
  expect(result.membership).toEqual({ kind: "listed", index: 0 });
  expect(result.parents.workingOid).toBe(f.oid);
  expect(result.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  const [index, working, untracked] = result.components;
  expect(index).toMatchObject({
    side: "index",
    presence: "present",
    basis: {
      fromOid: result.parents.baseOid,
      toOid: result.parents.indexOid,
      comparison: "parent",
    },
  });
  expect(working).toMatchObject({
    side: "working",
    presence: "present",
    basis: { fromOid: result.parents.indexOid, toOid: f.oid, comparison: "parent" },
  });
  expect(untracked).toMatchObject({
    side: "untracked",
    presence: "present",
    basis: { fromOid: null, toOid: result.parents.untrackedOid, comparison: "root" },
  });
  for (const [side, file, text] of [
    ["index", "safe.ts", "+index"],
    ["working", "safe.ts", "+working"],
    ["untracked", "note.ts", "+untracked"],
  ] as const) {
    const diff = await f.details.diff(f.context, { oid: f.oid, side, path: file });
    expect(diff.text).toContain(text);
    expect(diff.file?.path).toBe(file);
    expect(diff.basis).toEqual(result.components.find((c) => c.side === side)?.basis);
  }
  expect({
    head: await f.git("rev-parse", "HEAD"),
    index: await f.git("ls-files", "--stage"),
    file: await readFile(path.join(f.cwd, "safe.ts")),
  }).toEqual(before);
});
test("absent untracked component differs from an unchanged present component and immutable selection survives insert/drop", async () => {
  const f = await fixture(false);
  const original = await f.details.details(f.context, { oid: f.oid });
  expect(original.components[2]).toEqual({
    side: "untracked",
    presence: "absent",
    basis: { fromOid: null, toOid: null, comparison: "root" },
    files: [],
  });
  await expect(
    f.details.diff(f.context, { oid: f.oid, side: "untracked", path: "note.ts" }),
  ).rejects.toThrow("STASH_COMPONENT_ABSENT");
  await writeFile(path.join(f.cwd, "safe.ts"), "next\n");
  await f.git("stash", "push", "--message", "next");
  expect((await f.details.details(f.context, { oid: f.oid })).membership).toEqual({
    kind: "listed",
    index: 1,
  });
  await f.git("stash", "drop", "stash@{1}");
  const dropped = await f.details.details(f.context, { oid: f.oid });
  expect(dropped.membership).toEqual({ kind: "absent" });
  expect(dropped.classification).toBe("stash-shaped-candidate");
  expect(dropped.parents).toEqual(original.parents);
  await expect(f.details.details(f.context, { oid: "1".repeat(40) })).rejects.toThrow(
    "OBJECT_UNAVAILABLE",
  );
});
test("Developer rejects an historical protected untracked component as a whole result and denies initial path before Git", async () => {
  const f = await fixture(false);
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=untracked\n");
  await f.git("stash", "push", "--include-untracked", "--message", "owner");
  const oid = (await f.git("rev-parse", "refs/stash")).trim();
  f.developer();
  await expect(f.details.details(f.context, { oid })).rejects.toThrow("PATH_DENIED");
  const count = f.queries.length;
  await expect(f.details.diff(f.context, { oid, side: "untracked", path: ".env" })).rejects.toThrow(
    "PATH_DENIED",
  );
  expect(f.queries.length).toBe(count);
  await expect(
    f.details.diff(f.context, { oid, side: "untracked", path: "../../outside" }),
  ).rejects.toThrow("PATH_DENIED");
  expect(f.queries.length).toBe(count);
});
test("stash structural, actor and serialized output bounds never become empty successful detail", async () => {
  const f = await fixture();
  await expect(
    f.details.details(f.context, { oid: (await f.git("rev-parse", "HEAD")).trim() }),
  ).rejects.toThrow("NOT_STASH_SHAPED");
  await expect(
    new StashDetails({ ...f.ports, maxResponseBytes: 128 }).details(f.context, { oid: f.oid }),
  ).rejects.toThrow("OUTPUT_LIMIT");
  const count = f.queries.length;
  await expect(
    f.details.details({ ...f.context, workspaceId: "other" }, { oid: f.oid }),
  ).rejects.toThrow("DENIED");
  f.deny();
  await expect(f.details.details(f.context, { oid: f.oid })).rejects.toThrow("DENIED");
  expect(f.queries.length).toBe(count);
});

test("immutable details preserve rename provenance and decline both-name protected selections", async () => {
  const f = await fixture(false);
  await f.git("mv", "--", "safe.ts", "renamed.ts");
  await f.git("stash", "push", "--message", "rename");
  const oid = (await f.git("rev-parse", "refs/stash")).trim();
  f.developer();
  const result = await f.details.details(f.context, { oid });
  expect(result.components[0]?.files).toContainEqual(
    expect.objectContaining({ path: "renamed.ts", originalPath: "safe.ts", status: "R" }),
  );
  expect(
    (await f.details.diff(f.context, { oid, side: "index", path: "renamed.ts" })).file,
  ).toMatchObject({ path: "renamed.ts", oldPath: "safe.ts" });
  const g = await fixture(false);
  await writeFile(path.join(g.cwd, ".env"), "SYNTHETIC_SECRET=renamed\n");
  await g.git("add", "--", ".env");
  await g.git("commit", "-m", "owner base");
  await g.git("mv", "--", ".env", "public.ts");
  await g.git("stash", "push", "--message", "owner rename");
  const protectedOid = (await g.git("rev-parse", "refs/stash")).trim();
  g.developer();
  const count = g.queries.length;
  await expect(
    g.details.diff(g.context, { oid: protectedOid, side: "index", path: "public.ts" }),
  ).rejects.toThrow("PATH_DENIED");
  expect(g.queries.slice(count).some((args) => args.includes("--patch"))).toBe(false);
});

test("binary stash component statistics and parsed binary state remain actual facts", async () => {
  const f = await fixture(false);
  await writeFile(path.join(f.cwd, "binary.bin"), Buffer.from([0, 1, 2]));
  await f.git("add", "--", "binary.bin");
  await f.git("commit", "-m", "binary base");
  await writeFile(path.join(f.cwd, "binary.bin"), Buffer.from([0, 255, 2]));
  await f.git("add", "--", "binary.bin");
  await f.git("stash", "push");
  const oid = (await f.git("rev-parse", "refs/stash")).trim();
  const result = await f.details.details(f.context, { oid });
  expect(result.components[0]?.files).toContainEqual({
    path: "binary.bin",
    status: "M",
    binary: true,
    additions: null,
    deletions: null,
  });
  const diff = await f.details.diff(f.context, { oid, side: "index", path: "binary.bin" });
  expect(diff.binary).toBe(true);
  expect(diff.file?.status).toBe("binary");
  expect(result.components[1]?.files).toEqual([]);
  expect(result.components[1]?.presence).toBe("present");
});

test("late authority retirement before patch delivery denies rather than returning protected or stale data", async () => {
  const f = await fixture();
  const original = f.ports.git;
  const guarded = new StashDetails({
    ...f.ports,
    git: async (c, args, maxBytes) => {
      const value = await original(c, args, maxBytes);
      if (args.includes("--patch")) f.deny();
      return value;
    },
  });
  await expect(
    guarded.diff(f.context, { oid: f.oid, side: "working", path: "safe.ts" }),
  ).rejects.toThrow("DENIED");
});

test("actual duplicate stash OIDs expose ambiguity without assuming an index or changing Git", async () => {
  const f = await fixture(false);
  await writeFile(path.join(f.cwd, "safe.ts"), "different\n");
  await f.git("stash", "push", "--message", "different");
  await f.git("stash", "store", "--message", "same immutable source", f.oid);
  const before = await f.git("stash", "list", "--format=%H");
  const result = await f.details.details(f.context, { oid: f.oid });
  expect(result.membership).toEqual({ kind: "ambiguous", indices: [0, 2] });
  expect(await f.git("stash", "list", "--format=%H")).toBe(before);
});

test("immutable stash reads do not adopt an optional replacement commit view", async () => {
  const f = await fixture(false);
  const original = await f.details.details(f.context, { oid: f.oid });
  await writeFile(path.join(f.cwd, "safe.ts"), "replacement\n");
  await f.git("stash", "push", "--message", "replacement");
  const replacement = (await f.git("rev-parse", "refs/stash")).trim();
  await f.git("replace", f.oid, replacement);
  const result = await f.details.details(f.context, { oid: f.oid });
  expect(result.parents).toEqual(original.parents);
  const diff = await f.details.diff(f.context, { oid: f.oid, side: "working", path: "safe.ts" });
  expect(diff.text).toContain("+working");
  expect(diff.text).not.toContain("+replacement");
});
