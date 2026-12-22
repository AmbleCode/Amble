import { afterEach, expect, test } from "vitest";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { RefDetails, type RefContext, type RefPorts } from "./refs-details.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const fixtures: { root: string; reads: RefDetails }[] = [];
afterEach(async () => {
  for (const item of fixtures.splice(0)) {
    item.reads.dispose();
    await removeTempDir(item.root);
  }
});
async function fixture(unborn = false) {
  const root = await createTempDir("amble-refs-", { cleanup: "manual" });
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
  const command = (args: string[], maxOutputBytes = 1048576, acceptExitCodes?: number[]) =>
    runGitCommand(args, { cwd, envOverlay, maxOutputBytes, acceptExitCodes });
  const git = async (...args: string[]) => (await command(args)).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await git("config", "tag.gpgsign", "false");
  const commit = async (text: string) => {
    await git("add", "--", "safe.txt");
    await git("commit", "-m", text);
    return (await git("rev-parse", "HEAD")).trim();
  };
  let head: string | null = null;
  if (!unborn) {
    await writeFile(path.join(cwd, "safe.txt"), "base\n");
    head = await commit("base");
  }
  const context: RefContext = { workspaceId: "w", cwd, head, sourceGeneration: "current" };
  let allowed = true;
  let beforeWrite = async () => {};
  let afterGit = async (_args: string[]) => {};
  const calls: string[][] = [],
    writes: string[][] = [];
  const ports: RefPorts = {
    authorize: async (ctx) =>
      allowed && ctx.workspaceId === "w" && ctx.sourceGeneration === "current",
    authorizeWrite: async (ctx) =>
      allowed && ctx.workspaceId === "w" && ctx.sourceGeneration === "current",
    authorizePath: async () => true,
    withRepositoryRead: async (_context, read) => read(),
    sanitizeMetadata: (value) => value.replace(/https?:\/\/\S+/g, "[remote]"),
    git: async (_context, args, maxBytes) => {
      calls.push([...args]);
      const result = await command(args, maxBytes);
      await afterGit(args);
      return result.stdout;
    },
    reflogExists: async (_context, ref) =>
      (await command(["reflog", "exists", ref], 256, [0, 1])).exitCode === 0,
    mergeBases: async (_context, left, right) =>
      (await command(["merge-base", "--all", left, right], 8192, [0, 1])).stdout
        .trim()
        .split("\n")
        .filter(Boolean),
    beforeWrite: async () => beforeWrite(),
    writeGit: async (_context, args) => {
      writes.push([...args]);
      await command(args);
    },
  };
  const reads = new RefDetails(ports);
  fixtures.push({ root, reads });
  const bytes = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage", "-z"),
    working: await readFile(path.join(cwd, "safe.txt")),
  });
  return {
    root,
    cwd,
    git,
    command,
    commit,
    context,
    reads,
    ports,
    calls,
    writes,
    bytes,
    deny: () => {
      allowed = false;
    },
    before: (callback: () => Promise<void>) => {
      beforeWrite = callback;
    },
    after: (callback: (args: string[]) => Promise<void>) => {
      afterGit = callback;
    },
  };
}

test("actual local remote symbolic annotated and noncommit tags retain exact identities and truthful unknown policy", async () => {
  const f = await fixture();
  await f.git("remote", "add", "origin", "https://example.invalid/repository");
  await f.git("update-ref", "refs/remotes/origin/main", f.context.head!);
  await f.git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  await f.git("tag", "-a", "release", "-m", "release");
  const tagOid = (await f.git("rev-parse", "refs/tags/release")).trim();
  const blob = (await f.git("hash-object", "--", "safe.txt")).trim();
  await f.git("update-ref", "refs/tags/blob", blob);
  const result = await f.reads.details(f.context, {});
  expect(result.totalCount).toBe(5);
  expect(result.rows.find((row) => row.ref === "refs/tags/release")).toMatchObject({
    kind: "tag",
    oid: tagOid,
    objectType: "tag",
    commitOid: f.context.head,
  });
  expect(result.rows.find((row) => row.ref === "refs/tags/blob")).toMatchObject({
    oid: blob,
    objectType: "blob",
    commitOid: null,
    comparison: null,
  });
  expect(result.rows.find((row) => row.ref === "refs/remotes/origin/HEAD")?.symbolicTarget).toBe(
    "refs/remotes/origin/main",
  );
  expect(result.rows.find((row) => row.kind === "local")?.occupancy).toEqual({
    current: true,
    elsewhere: false,
  });
  expect(
    result.rows.every(
      (row) =>
        row.protection.status === "unknown" &&
        row.protection.source === null &&
        row.protection.revision === null,
    ),
  ).toBe(true);
  expect(JSON.stringify(result)).not.toContain(f.cwd);
});

test("actual configured missing upstream is distinct from none and resolved divergence", async () => {
  const f = await fixture();
  await f.git("remote", "add", "origin", "https://example.invalid/repository");
  await f.git("branch", "missing");
  await f.git("config", "branch.missing.remote", "origin");
  await f.git("config", "branch.missing.merge", "refs/heads/absent");
  let result = await f.reads.details(f.context, {});
  expect(result.rows.find((row) => row.ref === "refs/heads/main")?.upstream).toBeNull();
  expect(result.rows.find((row) => row.ref === "refs/heads/missing")?.upstream).toEqual({
    ref: "refs/remotes/origin/absent",
    status: "missing",
    oid: null,
    ahead: null,
    behind: null,
  });
  await f.git("update-ref", "refs/remotes/origin/absent", f.context.head!);
  result = await f.reads.details(f.context, {});
  expect(result.rows.find((row) => row.ref === "refs/heads/missing")?.upstream).toEqual({
    ref: "refs/remotes/origin/absent",
    status: "resolved",
    oid: f.context.head,
    ahead: 0,
    behind: 0,
  });
});

test("actual diverged and unrelated branches use real counts and nullable merge bases", async () => {
  const f = await fixture();
  const initial = f.context.head!;
  await f.git("switch", "-c", "feature");
  await writeFile(path.join(f.cwd, "safe.txt"), "feature\n");
  await f.commit("feature");
  await f.git("switch", "main");
  await writeFile(path.join(f.cwd, "safe.txt"), "main\n");
  f.context.head = await f.commit("main");
  const tree = (await f.git("rev-parse", "HEAD^{tree}")).trim();
  const unrelated = (await f.command(["commit-tree", tree, "-m", "unrelated"])).stdout.trim();
  await f.git("update-ref", "refs/heads/unrelated", unrelated);
  const result = await f.reads.details(f.context, {});
  expect(result.rows.find((row) => row.ref === "refs/heads/feature")?.comparison).toEqual({
    ahead: 1,
    behind: 1,
    mergeBaseOid: initial,
  });
  expect(result.rows.find((row) => row.ref === "refs/heads/unrelated")?.comparison).toEqual({
    ahead: 1,
    behind: 2,
    mergeBaseOid: null,
  });
});

test("linked worktree occupancy is conservative without emitting another source path", async () => {
  const f = await fixture();
  await f.git("branch", "occupied");
  const linked = path.join(f.root, "linked");
  await f.git("worktree", "add", "--", linked, "occupied");
  const result = await f.reads.details(f.context, {});
  expect(result.rows.find((row) => row.ref === "refs/heads/occupied")?.occupancy).toEqual({
    current: false,
    elsewhere: true,
  });
  expect(JSON.stringify(result)).not.toContain(linked);
});

test("paged refs are unique and private cursors reject config-only drift tampering and cross-workspace source", async () => {
  const f = await fixture();
  await f.git("branch", "another");
  await f.git("tag", "release");
  const first = await f.reads.details(f.context, { limit: 1 });
  const second = await f.reads.details(f.context, { limit: 1, cursor: first.nextCursor });
  expect(second.rows[0]!.ref).not.toBe(first.rows[0]!.ref);
  await expect(
    f.reads.details({ ...f.context, workspaceId: "other" }, { cursor: first.nextCursor }),
  ).rejects.toThrow("DENIED");
  await expect(f.reads.details(f.context, { cursor: first.nextCursor + "broken" })).rejects.toThrow(
    "INVALID_CURSOR",
  );
  await f.git("config", "branch.main.description", "changed private configuration");
  await expect(f.reads.details(f.context, { cursor: first.nextCursor })).rejects.toThrow(
    "STALE_REFS",
  );
});

test("actual tracking set and clear preserve staged and working selections without network calls", async () => {
  const f = await fixture();
  await f.git("remote", "add", "origin", "https://example.invalid/repository");
  await f.git("update-ref", "refs/remotes/origin/main", f.context.head!);
  await writeFile(path.join(f.cwd, "safe.txt"), "selected index\n");
  await f.git("add", "--", "safe.txt");
  await writeFile(path.join(f.cwd, "safe.txt"), "working draft\n");
  const before = await f.bytes();
  let page = await f.reads.details(f.context, {});
  await f.reads.tracking(f.context, {
    kind: "branchTrackingSet",
    branch: "refs/heads/main",
    branchOid: f.context.head!,
    upstream: "refs/remotes/origin/main",
    upstreamOid: f.context.head!,
    refsToken: page.refsToken,
  });
  expect(await f.git("config", "--get", "branch.main.remote")).toBe("origin\n");
  expect(await f.git("config", "--get", "branch.main.merge")).toBe("refs/heads/main\n");
  page = await f.reads.details(f.context, {});
  await f.reads.tracking(f.context, {
    kind: "branchTrackingClear",
    branch: "refs/heads/main",
    branchOid: f.context.head!,
    refsToken: page.refsToken,
    confirm: true,
  });
  expect(await f.bytes()).toEqual(before);
  expect(
    (await f.reads.details(f.context, {})).rows.find((row) => row.ref === "refs/heads/main")
      ?.upstream,
  ).toBeNull();
  expect(f.writes.map((args) => args[0])).toEqual(["branch", "branch"]);
  expect(f.calls.some((args) => args.includes("fetch") || args.includes("push"))).toBe(false);
});

test("tracking rejects stale config and late revocation before any fixed mutation", async () => {
  const f = await fixture();
  await f.git("branch", "upstream");
  let page = await f.reads.details(f.context, {});
  const operation = {
    kind: "branchTrackingSet" as const,
    branch: "refs/heads/main",
    branchOid: f.context.head!,
    upstream: "refs/heads/upstream",
    upstreamOid: f.context.head!,
    refsToken: page.refsToken,
  };
  await f.git("config", "branch.main.description", "changed");
  await expect(f.reads.tracking(f.context, operation)).rejects.toThrow("STALE_REFS");
  page = await f.reads.details(f.context, {});
  f.before(async () => f.deny());
  await expect(
    f.reads.tracking(f.context, { ...operation, refsToken: page.refsToken }),
  ).rejects.toThrow("DENIED");
  expect(f.writes).toHaveLength(0);
});

test("context field order preserves refs and reflog cursors and tracking while changed identity stays denied", async () => {
  const f = await fixture();
  const previousHead = f.context.head!;
  await writeFile(path.join(f.cwd, "safe.txt"), "second\n");
  f.context.head = await f.commit("second");
  await f.git("branch", "upstream");
  const readContext: RefContext = {
    workspaceId: f.context.workspaceId,
    cwd: f.context.cwd,
    sourceGeneration: f.context.sourceGeneration,
    head: f.context.head,
  };
  const executeContext: RefContext = {
    head: f.context.head,
    sourceGeneration: f.context.sourceGeneration,
    cwd: f.context.cwd,
    workspaceId: f.context.workspaceId,
  };
  const page = await f.reads.details(readContext, { limit: 1 });
  const next = await f.reads.details(executeContext, { limit: 1, cursor: page.nextCursor });
  expect(next.refsToken).toBe(page.refsToken);
  expect(next.rows[0]!.ref).not.toBe(page.rows[0]!.ref);
  const log = await f.reads.reflog(readContext, { limit: 1 });
  const older = await f.reads.reflog(executeContext, { limit: 1, cursor: log.nextCursor });
  expect(older.reflogToken).toBe(log.reflogToken);
  expect(older.entries[0]!.entryId).not.toBe(log.entries[0]!.entryId);
  const operation = {
    kind: "branchTrackingSet" as const,
    branch: "refs/heads/main",
    branchOid: f.context.head!,
    upstream: "refs/heads/upstream",
    upstreamOid: f.context.head!,
    refsToken: page.refsToken,
  };
  for (const changed of [
    { ...executeContext, head: previousHead },
    { ...executeContext, cwd: path.join(f.root, "other") },
  ])
    await expect(f.reads.tracking(changed, operation)).rejects.toThrow("STALE_REFS");
  for (const changed of [
    { ...executeContext, workspaceId: "other" },
    { ...executeContext, sourceGeneration: "other" },
  ])
    await expect(f.reads.tracking(changed, operation)).rejects.toThrow("DENIED");
  expect(f.writes).toHaveLength(0);
  const before = await f.bytes();
  await f.reads.tracking(executeContext, operation);
  expect(await f.bytes()).toEqual(before);
  expect(await f.git("config", "--get", "branch.main.merge")).toBe("refs/heads/upstream\n");
});

test("actual Unicode plus and leading-dash full refs enumerate and support scoped tracking and reflog", async () => {
  const f = await fixture();
  const refs = ["refs/heads/café", "refs/heads/feature+one", "refs/heads/-flag"];
  for (const ref of refs) {
    await f.git("check-ref-format", ref);
    await f.git("update-ref", "--create-reflog", ref, f.context.head!);
  }
  const page = await f.reads.details(f.context, { base: refs[0] });
  expect(page.base.ref).toBe(refs[0]);
  for (const ref of refs)
    expect(page.rows.find((row) => row.ref === ref)?.oid).toBe(f.context.head);
  const operation = {
    kind: "branchTrackingSet" as const,
    branch: refs[0]!,
    branchOid: f.context.head!,
    upstream: refs[1]!,
    upstreamOid: f.context.head!,
    refsToken: page.refsToken,
  };
  for (const invalid of [
    "refs/heads/a..b",
    "refs/heads/.hidden",
    "refs/heads/a.lock",
    "refs/heads/a@{b",
    "refs/heads/a\nb",
    "refs/heads/a b",
    "refs/heads/a\\b",
    "refs/heads/a//b",
    "refs/heads/a:other",
  ]) {
    const beforeCalls = f.calls.length;
    await expect(f.reads.tracking(f.context, { ...operation, branch: invalid })).rejects.toThrow(
      "INVALID_REF",
    );
    await expect(f.reads.reflog(f.context, { ref: invalid })).rejects.toThrow("INVALID_REF");
    expect(f.calls).toHaveLength(beforeCalls);
  }
  await f.reads.tracking(f.context, operation);
  expect(await f.git("config", "--get", "branch.café.merge")).toBe("refs/heads/feature+one\n");
  const log = await f.reads.reflog(f.context, { ref: refs[0] });
  expect(log.ref).toBe(refs[0]);
  expect(log.entries[0]!.oid).toBe(f.context.head);
});

test("actual reflog pages pin entry identity timestamp and sanitized subjects and reject changed logs", async () => {
  const f = await fixture();
  const initial = f.context.head!;
  await writeFile(path.join(f.cwd, "safe.txt"), "second\n");
  f.context.head = await f.commit("second");
  await f.git(
    "update-ref",
    "-m",
    "clone: from https://user:secret@host/repo?token=private",
    "HEAD",
    initial,
  );
  f.context.head = initial;
  const first = await f.reads.reflog(f.context, { limit: 1 });
  expect(first.entries[0]!.selector).toBe("HEAD@{0}");
  expect(first.entries[0]!.subject).toContain("[remote]");
  expect(first.entries[0]!.createdAt).toMatch(/^\d{4}-\d\d-\d\dT/);
  const second = await f.reads.reflog(f.context, { limit: 1, cursor: first.nextCursor });
  expect(second.entries[0]!.entryId).not.toBe(first.entries[0]!.entryId);
  await f.git("update-ref", "-m", "changed", "HEAD", (await f.git("rev-parse", "HEAD@{1}")).trim());
  await expect(f.reads.reflog(f.context, { limit: 1, cursor: first.nextCursor })).rejects.toThrow(
    "STALE_REFLOG",
  );
  expect(JSON.stringify(first)).not.toContain("secret");
});

test("base resolution retains legacy commit-valued namespaces without widening enumerated or tracking refs", async () => {
  const f = await fixture();
  const ref = "refs/notes/example";
  await f.git("update-ref", ref, f.context.head!);
  const page = await f.reads.details(f.context, { base: ref });
  expect(page.base).toEqual({ ref, oid: f.context.head });
  expect(page.rows.map((row) => row.ref)).toEqual(["refs/heads/main"]);
  const calls = f.calls.length;
  await expect(f.reads.details(f.context, { base: "HEAD^{tree}" })).rejects.toThrow("INVALID_REF");
  await expect(f.reads.reflog(f.context, { ref })).rejects.toThrow("INVALID_REF");
  await expect(
    f.reads.tracking(f.context, {
      kind: "branchTrackingSet",
      branch: "refs/heads/main",
      branchOid: f.context.head!,
      upstream: ref,
      upstreamOid: f.context.head!,
      refsToken: page.refsToken,
    }),
  ).rejects.toThrow("INVALID_REF");
  expect(f.calls).toHaveLength(calls);
  expect(f.writes).toHaveLength(0);
});

test("unborn HEAD yields truthful empty refs and reflog and admission retirement stops later IO", async () => {
  const f = await fixture(true);
  const refs = await f.reads.details(f.context, {});
  expect(refs.base).toEqual({ ref: null, oid: null });
  expect(refs.rows).toEqual([]);
  expect((await f.reads.reflog(f.context, {})).entries).toEqual([]);
  let returned = false;
  f.after(async () => {
    returned = true;
    f.deny();
  });
  await expect(f.reads.details(f.context, {})).rejects.toThrow("DENIED");
  expect(returned).toBe(true);
  f.reads.dispose();
  await expect(f.reads.details(f.context, {})).rejects.toThrow("DENIED");
});

test("bounded reflog scan reports incomplete coverage and serialized response expansion is refused", async () => {
  const f = await fixture();
  const fixedRow = `${f.context.head}\0entry\0HEAD@{2026-10-08T10:00:00+00:00}\n`;
  const raw = fixedRow.repeat(10001);
  const reads = new RefDetails({
    ...f.ports,
    git: async (context, args, maxBytes) =>
      args.includes("reflog") && args.includes("show") ? raw : f.ports.git(context, args, maxBytes),
  });
  const page = await reads.reflog(f.context, { limit: 1 });
  expect(page.coverage).toBe("bounded");
  expect(page.totalObserved).toBe(10000);
  expect(page.nextCursor).toBeDefined();
  const narrow = new RefDetails({ ...f.ports, maxResponseBytes: 100 });
  await expect(narrow.details(f.context, {})).rejects.toThrow("OUTPUT_LIMIT");
  reads.dispose();
  narrow.dispose();
});
