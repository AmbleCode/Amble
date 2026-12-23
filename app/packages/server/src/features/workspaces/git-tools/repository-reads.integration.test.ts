import { afterEach, expect, test } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { GitToolsService, runGitRepositoryMutation, type GitToolsPorts } from "./index.js";
import type {
  GitToolsHistoryPage,
  GitToolsBlame,
  GitToolsComparisonPage,
} from "@getpaseo/protocol/git-tools";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { cwd: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    await f.service.dispose();
    await removeTempDir(f.cwd);
  }
});
async function fixture() {
  const cwd = await createTempDir("amble-read-integration-", { cleanup: "manual" });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "a.txt"), "first\nold\n");
  await git("add", "--", "a.txt");
  await git("-c", "commit.gpgsign=false", "commit", "-m", "initial");
  const base = (await git("rev-parse", "HEAD")).trim();
  await writeFile(path.join(cwd, "a.txt"), "first\nnew\n");
  await git("add", "--", "a.txt");
  await git("-c", "commit.gpgsign=false", "commit", "-m", "second");
  let allowed = true;
  let pathsAllowed = true;
  const ports: GitToolsPorts = {
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    authorizePath: async (_id, p) => pathsAllowed && p !== ".env",
    invalidate: async () => {},
  };
  const service = new GitToolsService(ports);
  fixtures.push({ cwd, service });
  return {
    cwd,
    git,
    base,
    ports,
    service,
    deny: () => {
      allowed = false;
    },
    denyPaths: () => {
      pathsAllowed = false;
    },
  };
}
test("registered host read union returns paged history, exact blame and merge-base comparison", async () => {
  const f = await fixture();
  const first = (await f.service.read("w", { kind: "history", limit: 1 })) as GitToolsHistoryPage;
  const second = (await f.service.read("w", {
    kind: "history",
    limit: 1,
    cursor: first.nextCursor,
  })) as GitToolsHistoryPage;
  expect(first.entries[0]!.subject).toBe("second");
  expect(second.entries[0]!.subject).toBe("initial");
  const blame = (await f.service.read("w", {
    kind: "blame",
    path: "a.txt",
    startLine: 2,
    count: 1,
  })) as GitToolsBlame;
  expect(blame.lines[0]!.text).toBe("new");
  const comparison = (await f.service.read("w", {
    kind: "compare",
    base: f.base,
    head: "HEAD",
  })) as GitToolsComparisonPage;
  expect(comparison.mergeBaseOid).toBe(f.base);
  expect(comparison.files).toEqual([{ path: "a.txt", status: "M" }]);
  const comparedDiff = await f.service.read("w", {
    kind: "compareDiff",
    base: f.base,
    head: "HEAD",
    path: "a.txt",
  });
  expect(comparedDiff).toMatchObject({
    path: "a.txt",
    file: { path: "a.txt", additions: 1, deletions: 1 },
  });
});

test.each([false, true])(
  "history and snapshot admit a large index (split=%s) within a private metadata bound",
  async (split) => {
    const f = await fixture();
    const blob = (await f.git("rev-parse", "HEAD:a.txt")).trim();
    const paths = Array.from(
      { length: 4500 },
      (_, i) => `large-${String(i).padStart(5, "0")}-${"x".repeat(200)}.txt`,
    );
    await runGitCommand(["update-index", "--index-info"], {
      cwd: f.cwd,
      input: paths.map((relative) => `100644 ${blob}\t${relative}\n`).join(""),
    });
    await runGitCommand(["update-index", "--skip-worktree", "--stdin"], {
      cwd: f.cwd,
      input: paths.join("\n") + "\n",
    });
    await f.git("-c", "commit.gpgsign=false", "commit", "-m", "large index");
    if (split) await f.git("update-index", "--split-index");
    const inventory = await runGitCommand(["ls-files", "--stage", "-z"], { cwd: f.cwd });
    expect(Buffer.byteLength(inventory.stdout)).toBeGreaterThan(1048576);
    const history = await f.service.read("w", { kind: "history", limit: 1 });
    expect(history).toMatchObject({ entries: [{ subject: "large index" }] });
    const snapshot = await f.service.read("w", { kind: "snapshot" });
    expect(snapshot).toMatchObject({ files: [], stagedCount: 0 });
  },
);

test("index format rewrites preserve history when staged entries are unchanged", async () => {
  const f = await fixture();
  f.ports.runGit = async (args, options) => {
    const result = await runGitCommand(args, options);
    if (args.includes("log") && args.some((arg) => arg.startsWith("--skip=")))
      await f.git("update-index", "--index-version=4");
    return result;
  };
  const service = new GitToolsService(f.ports);
  fixtures.push({ cwd: f.cwd, service });
  await expect(service.read("w", { kind: "history" })).resolves.toMatchObject({
    entries: [{ subject: "second" }, { subject: "initial" }],
  });
});

test("staged blob changes during history IO reject the original read", async () => {
  const f = await fixture();
  const initialBlob = (await f.git("rev-parse", `${f.base}:a.txt`)).trim();
  f.ports.runGit = async (args, options) => {
    const result = await runGitCommand(args, options);
    if (args.includes("log") && args.some((arg) => arg.startsWith("--skip=")))
      await f.git("update-index", "--cacheinfo", `100644,${initialBlob},a.txt`);
    return result;
  };
  const service = new GitToolsService(f.ports);
  fixtures.push({ cwd: f.cwd, service });
  await expect(service.read("w", { kind: "history" })).rejects.toThrow("STALE_READ");
});
test("source mutation stales a cursor; source path and cross-workspace denial remain authoritative", async () => {
  const f = await fixture();
  const first = (await f.service.read("w", { kind: "history", limit: 1 })) as GitToolsHistoryPage;
  await writeFile(path.join(f.cwd, "a.txt"), "external working edit\n");
  await expect(
    f.service.read("w", { kind: "history", limit: 1, cursor: first.nextCursor }),
  ).rejects.toThrow("STALE_CURSOR");
  await expect(f.service.read("other", { kind: "history" })).rejects.toThrow("DENIED");
  await expect(f.service.read("w", { kind: "blame", path: ".env", count: 1 })).rejects.toThrow(
    "PATH_DENIED",
  );
});
test("path rights revoked after blame IO deny output", async () => {
  const f = await fixture();
  f.ports.runGit = async (args, options) => {
    const result = await runGitCommand(args, options);
    if (args.includes("blame")) f.denyPaths();
    return result;
  };
  const service = new GitToolsService(f.ports);
  fixtures.push({ cwd: f.cwd, service });
  await expect(service.read("w", { kind: "blame", path: "a.txt", count: 1 })).rejects.toThrow(
    "PATH_DENIED",
  );
});
test("external edit during history IO is rejected by final source coherence", async () => {
  const f = await fixture();
  f.ports.runGit = async (args, options) => {
    const result = await runGitCommand(args, options);
    if (args.includes("log") && args.some((a) => a.startsWith("--skip=")))
      await writeFile(path.join(f.cwd, "a.txt"), "changed during read\n");
    return result;
  };
  const service = new GitToolsService(f.ports);
  fixtures.push({ cwd: f.cwd, service });
  await expect(service.read("w", { kind: "history" })).rejects.toThrow("STALE_READ");
});
test("Developer source byte ceiling is enforced on the actual blame child output", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "x".repeat(130 * 1024) + "\n");
  await f.git("add", "--", "a.txt");
  await f.git("-c", "commit.gpgsign=false", "commit", "-m", "large line");
  const service = new GitToolsService({ ...f.ports, maxDiffBytes: 128 * 1024 });
  fixtures.push({ cwd: f.cwd, service });
  await expect(service.read("w", { kind: "blame", path: "a.txt", count: 1 })).rejects.toThrow(
    "OUTPUT_LIMIT",
  );
});
test("trusted optional classifications are preserved while missing classifications stay unknown", async () => {
  const f = await fixture();
  const unknown = (await f.service.read("w", { kind: "history", limit: 1 })) as GitToolsHistoryPage;
  expect(unknown.entries[0]!.isOnRemote).toBeUndefined();
  const service = new GitToolsService({
    ...f.ports,
    classifyCommit: async () => ({ isOnBase: true, isOnRemote: false }),
  });
  fixtures.push({ cwd: f.cwd, service });
  const known = (await service.read("w", { kind: "history", limit: 1 })) as GitToolsHistoryPage;
  expect(known.entries[0]).toMatchObject({ isOnBase: true, isOnRemote: false });
});

test("history read shares the legacy repository lease and sees the completed commit", async () => {
  const f = await fixture();
  let release!: () => void;
  let entered!: () => void;
  const admitted = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const legacy = runGitRepositoryMutation(f.cwd, async () => {
    entered();
    await gate;
    await writeFile(path.join(f.cwd, "a.txt"), "queued legacy\n");
    await f.git("add", "--", "a.txt");
    await f.git("-c", "commit.gpgsign=false", "commit", "-m", "queued commit");
  });
  await admitted;
  const pending = f.service.read("w", { kind: "history", limit: 1 });
  release();
  await legacy;
  const result = (await pending) as GitToolsHistoryPage;
  expect(result.entries[0]!.subject).toBe("queued commit");
});

test("immutable selected commit detail enters the registered host read union", async () => {
  const f = await fixture();
  const root = await f.service.read("w", { kind: "commitFiles", oid: f.base });
  expect(root).toMatchObject({
    oid: f.base,
    parentOid: null,
    comparison: "root",
    files: [{ path: "a.txt", status: "A", additions: 2, deletions: 0, binary: false }],
  });
  const patch = await f.service.read("w", { kind: "commitFileDiff", oid: f.base, path: "a.txt" });
  expect(patch).toMatchObject({ oid: f.base, path: "a.txt", comparison: "root" });
  expect("text" in patch && patch.text).toContain("+old");
});

test("structured returned bytes are bounded when raw patch is below Developer ceiling", async () => {
  const f = await fixture();
  const content =
    Array.from({ length: 2000 }, (_, i) => `export const value${i} = ${i};`).join("\n") + "\n";
  await writeFile(path.join(f.cwd, "large.ts"), content);
  await f.git("add", "--", "large.ts");
  await f.git("-c", "commit.gpgsign=false", "commit", "-m", "structured expansion");
  const oid = (await f.git("rev-parse", "HEAD")).trim();
  const raw = await f.git("diff", f.base, oid, "--", "large.ts");
  expect(Buffer.byteLength(raw)).toBeLessThan(128 * 1024);
  const service = new GitToolsService({ ...f.ports, maxDiffBytes: 128 * 1024 });
  fixtures.push({ cwd: f.cwd, service });
  await expect(
    service.read("w", { kind: "commitFileDiff", oid, path: "large.ts" }),
  ).rejects.toThrow("OUTPUT_LIMIT");
  await expect(
    service.read("w", { kind: "compareDiff", base: f.base, head: oid, path: "large.ts" }),
  ).rejects.toThrow("OUTPUT_LIMIT");
});
