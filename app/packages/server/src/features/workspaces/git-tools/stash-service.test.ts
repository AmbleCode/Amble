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
  for (const f of fixtures.splice(0)) {
    await f.service.dispose();
    await removeTempDir(f.root);
  }
});
async function fixture(secret = false) {
  const root = await createTempDir("amble-stash-service-", { cleanup: "manual" });
  const cwd = path.join(root, "repo");
  await mkdir(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "safe.ts"), "base\n");
  await git("add", "--", "safe.ts");
  await git("commit", "-m", "base");
  await writeFile(path.join(cwd, secret ? ".env" : "safe.ts"), "orphan bytes\n");
  await git("stash", "push", ...(secret ? ["--include-untracked"] : []), "--message", "orphan");
  const oid = (await git("rev-parse", "refs/stash")).trim();
  await git("stash", "drop", "stash@{0}");
  let allowed = true,
    developer = false;
  const writes: string[][] = [];
  const service = new GitToolsService({
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    invalidate: async () => {},
    requiresSourcePathAdmission: async () => developer,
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
      if (!developer) return true;
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    runGit: async (args, options) => {
      if (args.includes("store")) writes.push([...args]);
      return runGitCommand(args, options);
    },
  });
  fixtures.push({ root, service });
  const bytes = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage"),
    working: await readFile(path.join(cwd, "safe.ts")),
    diff: await git("diff", "--binary"),
  });
  return {
    root,
    cwd,
    git,
    oid,
    service,
    writes,
    bytes,
    developer: () => {
      developer = true;
    },
    deny: () => {
      allowed = false;
    },
  };
}
test("service immutable dropped detail and ref-only recovery return actual membership while preserving dirty index and working bytes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "safe.ts"), "selected index\n");
  await f.git("add", "--", "safe.ts");
  await writeFile(path.join(f.cwd, "safe.ts"), "working note\n");
  const before = await f.bytes();
  f.developer();
  const detail = await f.service.read("w", { kind: "stashDetails", oid: f.oid });
  expect("membership" in detail && detail.membership).toEqual({ kind: "absent" });
  const page = await f.service.read("w", { kind: "stashRecoveryCandidates", limit: 100 });
  if (!("entries" in page && "scanToken" in page)) throw new Error("expected candidates");
  const entry = page.entries.find((item) => item.oid === f.oid);
  if (!entry) throw new Error("expected orphan");
  const current = await f.service.read("w", { kind: "snapshot" });
  if (!("stateToken" in current)) throw new Error("expected snapshot");
  const result = await f.service.execute(
    "w",
    {
      kind: "stashRecover",
      candidateId: entry.candidateId,
      scanToken: page.scanToken,
      confirm: true,
    },
    current.head,
    current.stateToken,
  );
  expect(result.stashRecovery).toEqual({
    oid: f.oid,
    membership: { kind: "listed", index: 0 },
    effect: "stored",
  });
  expect(f.writes.length).toBe(1);
  expect(await f.bytes()).toEqual(before);
  expect((await f.git("rev-parse", "refs/stash")).trim()).toBe(f.oid);
});
test("service rejects protected dropped objects and foreign/revoked scans before a recovery mutation", async () => {
  const f = await fixture(true);
  f.developer();
  const before = await f.bytes();
  await expect(f.service.read("w", { kind: "stashDetails", oid: f.oid })).rejects.toThrow(
    "PATH_DENIED",
  );
  await expect(
    f.service.read("w", { kind: "stashRecoveryCandidates", limit: 100 }),
  ).rejects.toThrow("PATH_DENIED");
  await expect(
    f.service.read("other", { kind: "stashRecoveryCandidates", limit: 100 }),
  ).rejects.toThrow("DENIED");
  f.deny();
  await expect(f.service.read("w", { kind: "stashDetails", oid: f.oid })).rejects.toThrow("DENIED");
  expect(f.writes).toEqual([]);
  expect(await f.bytes()).toEqual(before);
});
test("recovery keeps unknown-result semantics if a normal project ref hook changes the index", async () => {
  const f = await fixture();
  const page = await f.service.read("w", { kind: "stashRecoveryCandidates", limit: 100 });
  if (!("entries" in page && "scanToken" in page)) throw new Error("expected candidates");
  const entry = page.entries.find((item) => item.oid === f.oid);
  if (!entry) throw new Error("expected orphan");
  await writeFile(
    path.join(f.cwd, ".git/hooks/reference-transaction"),
    '#!/bin/sh\nif [ "$1" = "committed" ]; then\n  echo hook > safe.ts\n  git add -- safe.ts\nfi\n',
    { mode: 0o755 },
  );
  const current = await f.service.read("w", { kind: "snapshot" });
  if (!("stateToken" in current)) throw new Error("expected snapshot");
  await expect(
    f.service.execute(
      "w",
      {
        kind: "stashRecover",
        candidateId: entry.candidateId,
        scanToken: page.scanToken,
        confirm: true,
      },
      current.head,
      current.stateToken,
    ),
  ).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(f.writes.length).toBe(1);
  expect((await f.git("rev-parse", "refs/stash")).trim()).toBe(f.oid);
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("hook\n");
});

test("production object lookup reports missing immutable stash availability without masking authority denial", async () => {
  const f = await fixture();
  await expect(f.service.read("w", { kind: "stashDetails", oid: "1".repeat(40) })).rejects.toThrow(
    "GIT_TOOLS_OBJECT_UNAVAILABLE",
  );
  f.deny();
  await expect(f.service.read("w", { kind: "stashDetails", oid: "1".repeat(40) })).rejects.toThrow(
    "GIT_TOOLS_DENIED",
  );
  expect(f.writes).toEqual([]);
});

test("ref-only recovery detects same-tree HEAD drift caused by an ordinary ref hook", async () => {
  const f = await fixture();
  const head = (await f.git("rev-parse", "HEAD")).trim(),
    tree = (await f.git("rev-parse", "HEAD^{tree}")).trim();
  const other = (
    await f.git("commit-tree", tree, "-p", head, "-m", "same tree different head")
  ).trim();
  const page = await f.service.read("w", { kind: "stashRecoveryCandidates", limit: 100 });
  if (!("entries" in page && "scanToken" in page)) throw new Error("expected candidates");
  const entry = page.entries.find((item) => item.oid === f.oid);
  if (!entry) throw new Error("expected orphan");
  const before = await f.bytes();
  await writeFile(
    path.join(f.cwd, ".git/hooks/reference-transaction"),
    `#!/bin/sh\nif [ "$1" = "committed" ]; then\n while read old new ref; do\n  if [ "$ref" = "refs/stash" ]; then git update-ref HEAD ${other}; fi\n done\nfi\n`,
    { mode: 0o755 },
  );
  const current = await f.service.read("w", { kind: "snapshot" });
  if (!("stateToken" in current)) throw new Error("expected snapshot");
  await expect(
    f.service.execute(
      "w",
      {
        kind: "stashRecover",
        candidateId: entry.candidateId,
        scanToken: page.scanToken,
        confirm: true,
      },
      current.head,
      current.stateToken,
    ),
  ).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  const after = await f.bytes();
  expect(after.head.trim()).toBe(other);
  expect(after.index).toBe(before.index);
  expect(after.working).toEqual(before.working);
  expect(after.diff).toBe(before.diff);
  expect(f.writes.length).toBe(1);
  expect((await f.git("rev-parse", "refs/stash")).trim()).toBe(f.oid);
});

test("production recovery refuses index500 membership before effect rather than returning a snapshot contradiction", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "safe.ts"), "other stash\n");
  await f.git("stash", "push", "--message", "other");
  const other = (await f.git("rev-parse", "refs/stash")).trim();
  let prior = "0".repeat(40);
  const sequence = [f.oid, ...Array<string>(500).fill(other)];
  await writeFile(
    path.join(f.cwd, ".git/logs/refs/stash"),
    sequence
      .map((oid, i) => {
        const row = `${prior} ${oid} Test <test@example.invalid> ${1700000000 + i} +0000\tfixture\n`;
        prior = oid;
        return row;
      })
      .join(""),
  );
  const details = await f.service.read("w", { kind: "stashDetails", oid: f.oid });
  expect("membership" in details && details.membership).toEqual({ kind: "listed", index: 500 });
  const page = await f.service.read("w", { kind: "stashRecoveryCandidates", limit: 100 });
  if (!("entries" in page && "scanToken" in page)) throw new Error("expected candidates");
  const entry = page.entries.find((item) => item.oid === f.oid);
  if (!entry) throw new Error("expected older candidate");
  const current = await f.service.read("w", { kind: "snapshot" });
  if (!("stateToken" in current)) throw new Error("expected snapshot");
  expect(current.stashes.length).toBe(500);
  expect(current.stashes.some((item) => item.oid === f.oid)).toBe(false);
  const before = await f.bytes();
  await expect(
    f.service.execute(
      "w",
      {
        kind: "stashRecover",
        candidateId: entry.candidateId,
        scanToken: page.scanToken,
        confirm: true,
      },
      current.head,
      current.stateToken,
    ),
  ).rejects.toThrow("STASH_PROJECTION_UNAVAILABLE");
  expect(f.writes).toEqual([]);
  expect(await f.bytes()).toEqual(before);
});
