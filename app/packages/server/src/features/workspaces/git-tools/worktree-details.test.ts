import { afterEach, expect, test } from "vitest";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  WorktreeDetails,
  type WorktreeContext,
  type WorktreePorts,
  type RegisteredGitWorktree,
} from "./worktree-details.js";
import { parseWorktreeObservations } from "./worktree-observations.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const dispose of cleanup.splice(0).toReversed()) await dispose();
});
async function fixture() {
  const root = await createTempDir("amble-worktree-details-", { cleanup: "manual" });
  cleanup.push(() => removeTempDir(root));
  const cwd = path.join(root, "repo"),
    linked = path.join(root, "linked"),
    external = path.join(root, "private-external");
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
  const git = async (at: string, ...args: string[]) =>
    (await runGitCommand(args, { cwd: at, envOverlay })).stdout;
  await git(cwd, "init", "-b", "main");
  await git(cwd, "config", "user.name", "Test");
  await git(cwd, "config", "user.email", "test@example.invalid");
  await git(cwd, "config", "commit.gpgsign", "false");
  await git(cwd, "config", "core.autocrlf", "false");
  await writeFile(path.join(cwd, "safe.txt"), "base\n");
  await git(cwd, "add", "--", "safe.txt");
  await git(cwd, "commit", "-m", "base");
  await git(cwd, "worktree", "add", "-b", "feature+one", linked);
  const common = path.join(cwd, ".git");
  const context: WorktreeContext = {
    workspaceId: "source",
    cwd,
    common,
    gitDir: common,
    sourceGeneration: "source-current",
  };
  let registered: RegisteredGitWorktree[] = [
    { workspaceId: "source", cwd, name: "Main", managed: false },
    { workspaceId: "linked", cwd: linked, name: "Linked", managed: true },
  ];
  let allowed = true,
    writable = true,
    targetAllowed = true;
  let before = async () => {};
  let afterTarget = async () => {};
  let afterChange = async () => {};
  const writes: string[][] = [],
    reads: string[] = [];
  const bytes = async (at: string) => ({
    head: await git(at, "rev-parse", "HEAD"),
    index: await git(at, "ls-files", "--stage", "-z"),
    tracked: await readFile(path.join(at, "safe.txt")),
    status: await git(at, "status", "--porcelain=v1", "-z", "--untracked-files=all"),
  });
  const ports: WorktreePorts = {
    authorize: async (ctx, write) => {
      if (!allowed || ctx.workspaceId !== "source" || (write && !writable))
        throw new Error("GIT_TOOLS_DENIED");
    },
    registered: async () => registered,
    observe: async () => {
      reads.push("observe");
      return git(cwd, "worktree", "list", "--porcelain", "-z");
    },
    target: async (_ctx, id) => {
      reads.push(id);
      if (!targetAllowed && id !== "source") throw new Error("GIT_TOOLS_DENIED");
      const row = registered.find((item) => item.workspaceId === id);
      if (!row) throw new Error("GIT_TOOLS_DENIED");
      const state = await bytes(row.cwd);
      const gitDir = path.resolve((await git(row.cwd, "rev-parse", "--absolute-git-dir")).trim());
      const result = {
        workspaceId: id,
        cwd: row.cwd,
        common,
        gitDir,
        head: state.head.trim(),
        dirty: !!state.status,
        registeredCwd: row.cwd,
        repositoryRoot: cwd,
        stateToken: createHash("sha256").update(JSON.stringify(state)).digest("hex"),
      };
      await afterTarget();
      if (!targetAllowed && id !== "source") throw new Error("GIT_TOOLS_DENIED");
      return result;
    },
    beforeWrite: async () => before(),
    validateTarget: async (ctx, target, write) => {
      await ports.authorize(ctx, write);
      if (
        (!targetAllowed && target.workspaceId !== "source") ||
        !registered.some((row) => row.workspaceId === target.workspaceId && row.cwd === target.cwd)
      )
        throw new Error("GIT_TOOLS_DENIED");
    },
    validateTargetSet: async (ctx, targets, write) => {
      for (const target of targets) await ports.validateTarget(ctx, target, write);
    },
    changeLock: async (_ctx, target, locked) => {
      const args = [
        "worktree",
        locked ? "lock" : "unlock",
        ...(locked ? ["--reason", "Fixed private reason"] : []),
        "--",
        target.cwd,
      ];
      writes.push(args);
      await git(cwd, ...args);
      await afterChange();
    },
  };
  const helper = new WorktreeDetails(ports);
  cleanup.push(async () => helper.dispose());
  return {
    root,
    cwd,
    linked,
    external,
    context,
    ports,
    helper,
    git,
    bytes,
    writes,
    reads,
    registrations: (rows: RegisteredGitWorktree[]) => {
      registered = rows;
    },
    rows: () => registered,
    deny: () => {
      allowed = false;
    },
    readOnly: () => {
      writable = false;
    },
    denyTarget: () => {
      targetAllowed = false;
    },
    before: (callback: () => Promise<void>) => {
      before = callback;
    },
    afterTarget: (callback: () => Promise<void>) => {
      afterTarget = callback;
    },
    afterChange: (callback: () => Promise<void>) => {
      afterChange = callback;
    },
  };
}
async function selected(f: Awaited<ReturnType<typeof fixture>>) {
  const page = await f.helper.details(f.context, {});
  const row = page.rows.find((item) => item.workspaceId === "linked");
  if (!row) throw new Error("missing registered linked worktree");
  return {
    page,
    row,
    operation: {
      kind: "worktreeLock" as const,
      worktreeId: row.worktreeId,
      worktreesToken: page.worktreesToken,
    },
  };
}

test("actual worktree observations page registered aliases and omit all external path and lock reason data", async () => {
  const f = await fixture();
  await f.git(f.cwd, "worktree", "add", "--detach", f.external);
  await f.git(f.cwd, "worktree", "lock", "--reason", "private-secret-reason", f.external);
  f.registrations([
    ...f.rows(),
    { workspaceId: "alias", cwd: f.linked, name: "Same linked work", managed: true },
  ]);
  await writeFile(path.join(f.linked, "safe.txt"), "dirty draft\n");
  let page = await f.helper.details(f.context, { limit: 1 });
  const token = page.worktreesToken,
    rows = [...page.rows];
  while (page.nextCursor) {
    page = await f.helper.details(f.context, { limit: 1, cursor: page.nextCursor });
    rows.push(...page.rows);
    expect(page.worktreesToken).toBe(token);
  }
  expect(page.totalCount).toBe(3);
  expect(page.omittedExternal).toBe(true);
  expect(new Set(rows.map((row) => row.workspaceId)).size).toBe(3);
  expect(rows.find((row) => row.workspaceId === "linked")).toMatchObject({
    kind: "linked",
    branch: "refs/heads/feature+one",
    dirty: true,
    missing: false,
  });
  expect(rows.find((row) => row.workspaceId === "source")).toMatchObject({
    kind: "main",
    dirty: false,
  });
  expect(rows.find((row) => row.workspaceId === "linked")?.worktreeId).toBe(
    rows.find((row) => row.workspaceId === "alias")?.worktreeId,
  );
  expect(JSON.stringify(rows)).not.toContain(f.root);
  expect(JSON.stringify(page)).not.toContain("private-secret");
  expect(f.writes).toEqual([]);
});

test("actual linked lock and fresh unlock preserve both worktrees HEAD index and working bytes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.linked, "safe.txt"), "staged\n");
  await f.git(f.linked, "add", "safe.txt");
  await writeFile(path.join(f.linked, "safe.txt"), "working\n");
  const before = [await f.bytes(f.cwd), await f.bytes(f.linked)];
  const selection = await selected(f);
  await f.helper.lock(f.context, selection.operation);
  await expect(f.helper.lock(f.context, selection.operation)).rejects.toThrow("STALE_WORKTREES");
  const fresh = await selected(f);
  expect(fresh.row.locked).toBe(true);
  await f.helper.lock(f.context, { ...fresh.operation, kind: "worktreeUnlock" });
  expect((await selected(f)).row.locked).toBe(false);
  expect([await f.bytes(f.cwd), await f.bytes(f.linked)]).toEqual(before);
  expect(f.writes).toHaveLength(2);
});

test("worktree identity source cursor and main-worktree denials perform no lock operation", async () => {
  const f = await fixture(),
    selection = await selected(f);
  const main = selection.page.rows.find((row) => row.kind === "main")!;
  await expect(
    f.helper.lock(f.context, { ...selection.operation, worktreeId: main.worktreeId }),
  ).rejects.toThrow("WORKTREE_NOT_LINKED");
  await expect(f.helper.lock(f.context, selection.operation)).rejects.toThrow("STALE_WORKTREES");
  const independent = await selected(f);
  await expect(
    f.helper.lock(f.context, { ...independent.operation, worktreeId: "forged" }),
  ).rejects.toThrow("INVALID_WORKTREE");
  await expect(
    f.helper.lock({ ...f.context, sourceGeneration: "changed" }, independent.operation),
  ).rejects.toThrow("STALE_WORKTREES");
  const count = f.reads.length;
  await expect(f.helper.details(f.context, { limit: 101 })).rejects.toThrow("INVALID_PAGE");
  expect(f.reads).toHaveLength(count);
  await expect(f.helper.details(f.context, { cursor: "forged" })).rejects.toThrow("INVALID_CURSOR");
  f.readOnly();
  await expect(f.helper.lock(f.context, selection.operation)).rejects.toThrow("DENIED");
  expect(f.writes).toEqual([]);
});

test("fresh worktree views never refresh old target-state guards and registry changes stale selection", async () => {
  const f = await fixture(),
    old = await selected(f);
  await writeFile(path.join(f.linked, "safe.txt"), "new draft\n");
  const fresh = await selected(f);
  expect(fresh.page.worktreesToken).not.toBe(old.page.worktreesToken);
  await expect(f.helper.lock(f.context, old.operation)).rejects.toThrow("STALE_WORKTREES");
  f.registrations(f.rows().map((row) => Object.assign({}, row, { name: row.name + " changed" })));
  await expect(f.helper.lock(f.context, fresh.operation)).rejects.toThrow("STALE_WORKTREES");
  expect(f.writes).toEqual([]);
});

test("actual late target changes and authority narrowing before write refuse without lock effects", async () => {
  const f = await fixture(),
    selection = await selected(f);
  f.before(async () => {
    await writeFile(path.join(f.linked, "safe.txt"), "changed after source guard\n");
  });
  await expect(f.helper.lock(f.context, selection.operation)).rejects.toThrow("STALE_WORKTREES");
  f.before(async () => {
    f.denyTarget();
  });
  const fresh = await selected(f);
  await expect(f.helper.lock(f.context, fresh.operation)).rejects.toThrow("DENIED");
  expect(f.writes).toEqual([]);
});

test("late authority retirement and disposed reads never deliver a worktree projection", async () => {
  const f = await fixture();
  f.afterTarget(async () => {
    f.deny();
  });
  await expect(f.helper.details(f.context, {})).rejects.toThrow("DENIED");
  const other = await fixture();
  let release!: () => void, entered!: () => void;
  const waiting = new Promise<void>((resolve) => {
      release = resolve;
    }),
    started = new Promise<void>((resolve) => {
      entered = resolve;
    });
  other.afterTarget(async () => {
    entered();
    await waiting;
  });
  const pending = other.helper.details(other.context, {});
  const rejected = expect(pending).rejects.toThrow("DENIED");
  await started;
  other.helper.dispose();
  release();
  await rejected;
  expect(other.writes).toEqual([]);
});

test("successful lock followed by lost delivery authority is unknown and never retried", async () => {
  const f = await fixture(),
    selection = await selected(f);
  f.afterChange(async () => {
    f.deny();
  });
  await expect(f.helper.lock(f.context, selection.operation)).rejects.toThrow(
    "RESULT_UNKNOWN_REFRESH_REQUIRED",
  );
  expect(f.writes).toHaveLength(1);
  const observed = parseWorktreeObservations(
    await f.git(f.cwd, "worktree", "list", "--porcelain", "-z"),
  );
  expect(observed.find((row) => path.resolve(row.cwd) === f.linked)?.locked).toBe(true);
});

test("private worktree observation parser refuses contradictory duplicate and unsupported records", () => {
  const cwd = path.resolve("test-worktree"),
    head = "a".repeat(40);
  const row = `worktree ${cwd}\0HEAD ${head}\0branch refs/heads/café\0\0`;
  expect(parseWorktreeObservations(row)[0]?.branch).toBe("refs/heads/café");
  for (const invalid of [
    row + row,
    `worktree relative\0HEAD ${head}\0\0`,
    row.replace("branch refs/heads/café", "branch refs/remotes/origin/main"),
    row.replace("\0\0", "\0detached\0\0"),
    row.replace("\0\0", "\0unknown unsafe\0\0"),
  ])
    expect(() => parseWorktreeObservations(invalid)).toThrow("INVALID_WORKTREE_METADATA");
});
