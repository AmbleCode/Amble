import { afterEach, expect, test } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { assertDeveloperHistoricalSourceAccess } from "../../../server/file-explorer/service.js";
import { StashRecovery } from "./stash-recovery.js";
import type { StashReadPorts } from "./stash-details.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { cwd: string; recovery: StashRecovery }[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    f.recovery.dispose();
    await removeTempDir(f.cwd);
  }
});
async function fixture(protectedFile = false) {
  const cwd = await createTempDir("amble-stash-recovery-", { cleanup: "manual" });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.invalid");
  await git("config", "core.autocrlf", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "safe.ts"), "base\n");
  await git("add", "--", "safe.ts");
  await git("commit", "-m", "base");
  const make = async (message: string) => {
    await writeFile(path.join(cwd, protectedFile ? ".env" : "safe.ts"), message + "\n");
    await git(
      "stash",
      "push",
      ...(protectedFile ? ["--include-untracked"] : []),
      "--message",
      message,
    );
    const oid = (await git("rev-parse", "refs/stash")).trim();
    await git("stash", "drop", "stash@{0}");
    return oid;
  };
  const oid = await make("orphan");
  let allowed = true,
    restricted = false;
  const commands: string[][] = [];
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
      commands.push(args);
      return (await runGitCommand(args, { cwd: c.cwd, maxOutputBytes })).stdout;
    },
    sanitizeMetadata: (value) => value,
  };
  const recovery = new StashRecovery(ports);
  fixtures.push({ cwd, recovery });
  const context = { workspaceId: "w", cwd, sourceGeneration: "source-generation" };
  const bytes = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage"),
    file: await readFile(path.join(cwd, "safe.ts")),
    stash: await git("stash", "list", "--format=%H"),
  });
  return {
    cwd,
    git,
    make,
    oid,
    ports,
    recovery,
    context,
    commands,
    bytes,
    developer: () => {
      restricted = true;
    },
    deny: () => {
      allowed = false;
    },
  };
}
test("actual orphan scan issues immutable eligible IDs and complete coverage without restoring index or worktree", async () => {
  const f = await fixture();
  const before = await f.bytes();
  const page = await f.recovery.read(f.context, { limit: 100 });
  expect(page.coverage).toBe("complete");
  expect(page.stoppedBy).toBe("end");
  expect(page.nextCursor).toBeUndefined();
  const selected = page.entries.find((entry) => entry.oid === f.oid);
  expect(selected).toBeDefined();
  expect(page.scannedCount).toBeGreaterThanOrEqual(page.entries.length);
  const choice = await f.recovery.select(f.context, selected!.candidateId, page.scanToken);
  expect(choice).toEqual({ oid: f.oid, stashRef: "" });
  expect(await f.bytes()).toEqual(before);
  expect(
    f.commands.some(
      (args) => args.includes("store") || args.includes("apply") || args.includes("pop"),
    ),
  ).toBe(false);
});
test("bounded candidate paging uses opaque source-bound cursors without duplicate identities or fabricated completeness", async () => {
  const f = await fixture();
  const other = await f.make("other orphan");
  const first = await f.recovery.read(f.context, { limit: 1 });
  expect(first.coverage).toBe("partial");
  expect(first.nextCursor).toBeDefined();
  const second = await f.recovery.read(f.context, { limit: 1, cursor: first.nextCursor });
  expect(second.scanToken).toBe(first.scanToken);
  expect(second.coverage).toBe("complete");
  expect(new Set([...first.entries, ...second.entries].map((entry) => entry.oid))).toEqual(
    new Set([f.oid, other]),
  );
  await expect(
    f.recovery.read({ ...f.context, sourceGeneration: "changed" }, { cursor: first.nextCursor }),
  ).rejects.toThrow("STALE_STASH_SCAN");
  await expect(
    f.recovery.read(f.context, { cursor: first.nextCursor!.slice(0, -1) + "z" }),
  ).rejects.toThrow("INVALID_CURSOR");
  await expect(f.recovery.select(f.context, "1".repeat(64), first.scanToken)).rejects.toThrow(
    "INVALID_STASH_CANDIDATE",
  );
});
test("protected orphan data, changed stash refs and retired actors never authorize a recover selection", async () => {
  const protectedFixture = await fixture(true);
  protectedFixture.developer();
  await expect(
    protectedFixture.recovery.read(protectedFixture.context, { limit: 100 }),
  ).rejects.toThrow("PATH_DENIED");
  const f = await fixture();
  const page = await f.recovery.read(f.context, { limit: 100 });
  const entry = page.entries.find((item) => item.oid === f.oid)!;
  await f.git("stash", "store", "--message", "external recovery", f.oid);
  await expect(f.recovery.select(f.context, entry.candidateId, page.scanToken)).rejects.toThrow(
    "STALE_STASH_SCAN",
  );
  f.deny();
  const count = f.commands.length;
  await expect(f.recovery.read(f.context, { limit: 100 })).rejects.toThrow("DENIED");
  await expect(f.recovery.select(f.context, entry.candidateId, page.scanToken)).rejects.toThrow(
    "DENIED",
  );
  expect(f.commands.length).toBe(count);
});
test("expired and cross-workspace scans deny before selection and disposal never leaves an issued grant", async () => {
  const f = await fixture();
  const page = await f.recovery.read(f.context, { limit: 100 });
  const entry = page.entries.find((item) => item.oid === f.oid)!;
  await expect(
    f.recovery.select({ ...f.context, workspaceId: "other" }, entry.candidateId, page.scanToken),
  ).rejects.toThrow("DENIED");
  const original = Date.now;
  Date.now = () => page.expiresAtMs + 1;
  try {
    await expect(f.recovery.select(f.context, entry.candidateId, page.scanToken)).rejects.toThrow(
      "STALE_STASH_SCAN",
    );
  } finally {
    Date.now = original;
  }
  f.recovery.dispose();
  const count = f.commands.length;
  await expect(f.recovery.read(f.context, { limit: 100 })).rejects.toThrow("DENIED");
  expect(f.commands.length).toBe(count);
});

test.each([499, 500])(
  "actual large stash logs retain truthful index %s and refuse unsupported recovery projection",
  async (index) => {
    const f = await fixture();
    const other = await f.make("other");
    await f.git("stash", "store", "--message", "list head", other);
    const sequence = [f.oid, ...Array<string>(index).fill(other)];
    let prior = "0".repeat(40);
    const log = sequence
      .map((oid, i) => {
        const row = `${prior} ${oid} Test <test@example.invalid> ${1700000000 + i} +0000\tfixture\n`;
        prior = oid;
        return row;
      })
      .join("");
    await writeFile(path.join(f.cwd, ".git/logs/refs/stash"), log);
    expect((await f.git("stash", "list", "--format=%H")).trim().split("\n").length).toBe(index + 1);
    const page = await f.recovery.read(f.context, { limit: 100 });
    const entry = page.entries.find((item) => item.oid === f.oid);
    if (!entry) throw new Error("expected older stash candidate");
    if (index === 499)
      expect(await f.recovery.select(f.context, entry.candidateId, page.scanToken)).toMatchObject({
        oid: f.oid,
      });
    else
      await expect(f.recovery.select(f.context, entry.candidateId, page.scanToken)).rejects.toThrow(
        "STASH_PROJECTION_UNAVAILABLE",
      );
    expect(f.commands.some((args) => args.includes("store") || args.includes("apply"))).toBe(false);
  },
);

test("an actual duplicate membership crossing the snapshot boundary is refused before any recovery effect", async () => {
  const f = await fixture();
  const other = await f.make("other");
  await f.git("stash", "store", "--message", "list head", other);
  const sequence = [f.oid, ...Array<string>(498).fill(other), f.oid, other];
  let prior = "0".repeat(40);
  await writeFile(
    path.join(f.cwd, ".git/logs/refs/stash"),
    sequence
      .map((oid, i) => {
        const line = `${prior} ${oid} Test <test@example.invalid> ${1700000000 + i} +0000\tfixture\n`;
        prior = oid;
        return line;
      })
      .join(""),
  );
  const page = await f.recovery.read(f.context, { limit: 100 });
  const entry = page.entries.find((item) => item.oid === f.oid);
  if (!entry) throw new Error("expected duplicate candidate");
  await expect(f.recovery.select(f.context, entry.candidateId, page.scanToken)).rejects.toThrow(
    "STASH_PROJECTION_UNAVAILABLE",
  );
  expect(
    (await f.git("stash", "list", "--format=%H"))
      .trim()
      .split("\n")
      .flatMap((oid, index) => (oid === f.oid ? [index] : [])),
  ).toEqual([1, 500]);
});
