import { afterEach, expect, test, vi } from "vitest";
import { writeFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { GitToolsService, runGitRepositoryMutation } from "./index.js";
import type {
  GitToolsDiff,
  GitToolsSnapshot,
  GitToolsOperation,
} from "@getpaseo/protocol/git-tools";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { cwd: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    await f.service.dispose();
    await removeTempDir(f.cwd);
  }
});
async function fixture(content = "one\nold\nend\n") {
  const cwd = await createTempDir("amble-lines-", { cleanup: "manual" });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "a.txt"), content);
  await git("add", "--", "a.txt");
  await git("-c", "commit.gpgsign=false", "commit", "-m", "initial");
  let permitted = true;
  const service = new GitToolsService({
    authorize: async (id) => id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    authorizePath: async (_id, p) => permitted && p !== ".env",
    invalidate: vi.fn(async () => {}),
  });
  fixtures.push({ cwd, service });
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const diff = async (p = "a.txt", side: "working" | "staged" = "working") =>
    (await service.read("w", { kind: "diff", path: p, side })) as GitToolsDiff;
  const execute = async (op: GitToolsOperation, s?: GitToolsSnapshot) => {
    s ??= await snapshot();
    return service.execute("w", op, s.head, s.stateToken);
  };
  return {
    cwd,
    git,
    diff,
    snapshot,
    execute,
    deny: () => {
      permitted = false;
    },
  };
}
const ids = (d: GitToolsDiff, kind?: "add" | "remove") =>
  d.hunks
    .flatMap((h) => h.lines ?? [])
    .filter((l) => !kind || l.kind === kind)
    .map((l) => l.id);
test("stage and unstage selected lines preserve unselected changes and worktree", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "one\nnew\nend\n");
  let d = await f.diff();
  await f.execute({
    kind: "stageLines",
    path: "a.txt",
    lineIds: ids(d, "add"),
    diffToken: d.diffToken,
  });
  expect(await f.git("show", ":a.txt")).toBe("one\nold\nnew\nend\n");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("one\nnew\nend\n");
  d = await f.diff("a.txt", "staged");
  await f.execute({ kind: "unstageLines", path: "a.txt", lineIds: ids(d), diffToken: d.diffToken });
  expect(await f.git("show", ":a.txt")).toBe("one\nold\nend\n");
});
test("partial new-file staging, unstaging and discard retain remaining text", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "new.txt"), "first\nsecond\nthird");
  let d = await f.diff("new.txt");
  await f.execute({
    kind: "stageLines",
    path: "new.txt",
    lineIds: [ids(d)[1]!],
    diffToken: d.diffToken,
  });
  expect(await f.git("show", ":new.txt")).toBe("second\n");
  d = await f.diff("new.txt", "staged");
  await f.execute({
    kind: "unstageLines",
    path: "new.txt",
    lineIds: ids(d),
    diffToken: d.diffToken,
  });
  d = await f.diff("new.txt");
  await f.execute({
    kind: "discardLines",
    path: "new.txt",
    lineIds: [ids(d)[0]!],
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "new.txt"), "utf8")).toBe("second\nthird");
});
test("discard working selections and full file preserve precisely staged index", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "staged\n");
  await f.git("add", "--", "a.txt");
  await writeFile(path.join(f.cwd, "a.txt"), "working\n");
  let d = await f.diff();
  await f.execute({
    kind: "discardLines",
    path: "a.txt",
    lineIds: ids(d),
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await f.git("show", ":a.txt")).toBe("staged\n");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("staged\n");
  await writeFile(path.join(f.cwd, "a.txt"), "again\n");
  d = await f.diff();
  await f.execute({ kind: "discardFile", path: "a.txt", diffToken: d.diffToken, confirm: true });
  expect(await f.git("show", ":a.txt")).toBe("staged\n");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("staged\n");
});
test("stale line revision and protected writes deny without changes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "new\n");
  const d = await f.diff();
  await writeFile(path.join(f.cwd, "a.txt"), "later\n");
  await expect(
    f.execute({ kind: "stageLines", path: "a.txt", lineIds: ids(d), diffToken: d.diffToken }),
  ).rejects.toThrow("STALE_DIFF");
  const fresh = await f.diff();
  f.deny();
  await expect(
    f.execute({ kind: "discardFile", path: "a.txt", diffToken: fresh.diffToken, confirm: true }),
  ).rejects.toThrow("PATH_DENIED");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("later\n");
});

test("CRLF and absent final newline survive exact line staging and discard", async () => {
  const f = await fixture("old\r\nend");
  await writeFile(path.join(f.cwd, "a.txt"), "new\r\nend");
  let d = await f.diff();
  await f.execute({ kind: "stageLines", path: "a.txt", lineIds: ids(d), diffToken: d.diffToken });
  expect(await f.git("show", ":a.txt")).toBe("new\r\nend");
  await writeFile(path.join(f.cwd, "a.txt"), "later\r\nend");
  d = await f.diff();
  await f.execute({
    kind: "discardLines",
    path: "a.txt",
    lineIds: ids(d),
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("new\r\nend");
});

test("partial deletion staging preserves remaining index lines; full discard restores only worktree", async () => {
  const f = await fixture();
  await rm(path.join(f.cwd, "a.txt"));
  let d = await f.diff();
  await f.execute({
    kind: "stageLines",
    path: "a.txt",
    lineIds: [ids(d)[1]!],
    diffToken: d.diffToken,
  });
  expect(await f.git("show", ":a.txt")).toBe("one\nend\n");
  d = await f.diff();
  await f.execute({ kind: "discardFile", path: "a.txt", diffToken: d.diffToken, confirm: true });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("one\nend\n");
});

test("staged rename destination keeps rename index and discards only unstaged content", async () => {
  const f = await fixture();
  await f.git("mv", "--", "a.txt", "renamed.txt");
  await writeFile(path.join(f.cwd, "renamed.txt"), "changed\n");
  const d = await f.diff("renamed.txt");
  await f.execute({
    kind: "discardFile",
    path: "renamed.txt",
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await f.git("show", ":renamed.txt")).toBe("one\nold\nend\n");
  expect(await f.git("diff", "--cached", "--name-status")).toContain("R100");
});

test("new line operation queues behind legacy mutation and rejects retired selection", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "new\n");
  const d = await f.diff();
  const s = await f.snapshot();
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
    await f.git("add", "--", "a.txt");
  });
  await admitted;
  const next = f.execute(
    { kind: "stageLines", path: "a.txt", lineIds: ids(d), diffToken: d.diffToken },
    s,
  );
  const assertion = expect(next).rejects.toThrow("STALE");
  release();
  await legacy;
  await assertion;
  expect(await f.git("show", ":a.txt")).toBe("new\n");
});

test("destructive confirmation and Windows/path aliases are rejected before mutation", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "new\n");
  const d = await f.diff();
  const op = { kind: "discardFile", path: "a.txt", diffToken: d.diffToken };
  await expect(f.execute(op as GitToolsOperation)).rejects.toThrow();
  for (const p of ["../../a.txt", "a.txt:stream", "a.txt.", ".env"])
    await expect(
      f.execute({ kind: "discardFile", path: p, diffToken: d.diffToken, confirm: true }),
    ).rejects.toThrow();
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("new\n");
});

test("final-line-only additions and removals without newline preserve exact bytes", async () => {
  const f = await fixture("first\nold");
  await writeFile(path.join(f.cwd, "a.txt"), "first\nnew");
  let d = await f.diff();
  await f.execute({
    kind: "stageLines",
    path: "a.txt",
    lineIds: ids(d, "add"),
    diffToken: d.diffToken,
  });
  expect(Buffer.from(await f.git("show", ":a.txt"))).toEqual(Buffer.from("first\nold\nnew"));
  expect(await readFile(path.join(f.cwd, "a.txt"))).toEqual(Buffer.from("first\nnew"));
  d = await f.diff("a.txt", "staged");
  await f.execute({ kind: "unstageLines", path: "a.txt", lineIds: ids(d), diffToken: d.diffToken });
  expect(Buffer.from(await f.git("show", ":a.txt"))).toEqual(Buffer.from("first\nold"));
  d = await f.diff();
  await f.execute({
    kind: "stageLines",
    path: "a.txt",
    lineIds: ids(d, "remove"),
    diffToken: d.diffToken,
  });
  expect(Buffer.from(await f.git("show", ":a.txt"))).toEqual(Buffer.from("first\n"));
  d = await f.diff();
  await f.execute({
    kind: "discardLines",
    path: "a.txt",
    lineIds: ids(d, "add"),
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "a.txt"))).toEqual(Buffer.from("first\n"));
  expect(Buffer.from(await f.git("show", ":a.txt"))).toEqual(Buffer.from("first\n"));
});

test("tracked binary full discard restores index bytes and preserves unrelated staged selection", async () => {
  const f = await fixture();
  const original = Buffer.from([0, 1, 2, 255]);
  const staged = Buffer.from([0, 3, 4, 254]);
  await writeFile(path.join(f.cwd, "binary.bin"), original);
  await f.git("add", "--", "binary.bin");
  await f.git("-c", "commit.gpgsign=false", "commit", "-m", "binary base");
  await writeFile(path.join(f.cwd, "binary.bin"), staged);
  await writeFile(path.join(f.cwd, "a.txt"), "unrelated staged\n");
  await f.git("add", "--", "binary.bin", "a.txt");
  const tree = await f.git("write-tree");
  await writeFile(path.join(f.cwd, "binary.bin"), Buffer.from([0, 8, 9, 253]));
  const d = await f.diff("binary.bin");
  expect(d.hunks).toEqual([]);
  await f.execute({
    kind: "discardFile",
    path: "binary.bin",
    diffToken: d.diffToken,
    confirm: true,
  });
  expect(await readFile(path.join(f.cwd, "binary.bin"))).toEqual(staged);
  expect(await f.git("write-tree")).toBe(tree);
  expect(await f.git("show", ":a.txt")).toBe("unrelated staged\n");
});
