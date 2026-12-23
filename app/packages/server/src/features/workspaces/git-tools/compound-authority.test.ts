import { afterEach, expect, test } from "vitest";
import { mkdir, readFile, writeFile, rm, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import type { GitToolsOperation, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  assertDeveloperSourceAccess,
  assertDeveloperHistoricalSourceAccess,
} from "../../../server/file-explorer/service.js";
import { GitToolsService } from "./index.js";
import { planCompoundPaths, readCompoundMarkers } from "./compound-paths.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const owned: { root: string; service: GitToolsService }[] = [];
afterEach(async () => {
  for (const item of owned.splice(0)) {
    await item.service.dispose();
    await removeTempDir(item.root);
  }
});
async function fixture() {
  const root = await createTempDir("amble-compound-policy-", { cleanup: "manual" });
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
  const base = (await git("rev-parse", "HEAD")).trim();
  let restricted = false;
  let allowed = true;
  let barrier: (() => Promise<void>) | undefined;
  const mutations: string[] = [];
  const historicalPaths: string[] = [];
  const service = new GitToolsService({
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    invalidate: async () => {},
    requiresSourcePathAdmission: async () => restricted,
    authorizePath: async (_id, relativePath) => {
      if (!restricted) return true;
      try {
        await assertDeveloperSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    authorizeHistoricalPath: async (_id, relativePath) => {
      if (restricted) historicalPaths.push(relativePath);
      const next = barrier;
      barrier = undefined;
      await next?.();
      if (!restricted) return true;
      try {
        await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath });
        return true;
      } catch {
        return false;
      }
    },
    runGit: async (args, options) => {
      for (const command of ["reset", "merge", "rebase", "cherry-pick", "revert", "commit"])
        if (args.includes(command)) mutations.push(command);
      return runGitCommand(args, options);
    },
  });
  owned.push({ root, service });
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const execute = async (requestedOperation: GitToolsOperation, selected?: GitToolsSnapshot) => {
    const current = selected ?? (await snapshot());
    return service.execute("w", requestedOperation, current.head, current.stateToken);
  };
  const fingerprint = async () => ({
    head: await git("rev-parse", "HEAD"),
    index: await git("ls-files", "--stage"),
    refs: await git("show-ref"),
    status: await git("status", "--porcelain=v1"),
    safe: await readFile(path.join(cwd, "safe.ts"), "utf8"),
    secret: existsSync(path.join(cwd, ".env"))
      ? await readFile(path.join(cwd, ".env"), "utf8")
      : null,
  });
  return {
    root,
    cwd,
    base,
    git,
    service,
    snapshot,
    execute,
    fingerprint,
    mutations,
    historicalPaths,
    developer: () => {
      restricted = true;
    },
    owner: () => {
      restricted = false;
    },
    revoke: () => {
      allowed = false;
    },
    barrier: (run: () => Promise<void>) => {
      barrier = run;
    },
  };
}
const starts = ["mixed", "hard", "merge", "rebase", "cherryPick", "revert"] as const;
function operation(kind: (typeof starts)[number]): GitToolsOperation {
  return kind === "mixed" || kind === "hard"
    ? { kind: "reset", mode: kind, ref: "target", confirm: true }
    : { kind, ref: "target" };
}
test.each(starts)(
  "Developer compound %s denies actual protected target before a mutation child",
  async (kind) => {
    const f = await fixture();
    await f.git("checkout", "-b", "target");
    await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=target\n");
    await f.git("add", "--", ".env");
    await f.git("commit", "-m", "owner protected");
    if (kind !== "revert") await f.git("checkout", "main");
    f.developer();
    const before = await f.fingerprint();
    await expect(f.execute(operation(kind))).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
    expect(await f.fingerprint()).toEqual(before);
    expect(f.mutations).toEqual([]);
  },
  60000,
);
test.each(starts)(
  "Developer compound %s retains ordinary safe-file behavior",
  async (kind) => {
    const f = await fixture();
    await f.git("checkout", "-b", "target");
    await writeFile(path.join(f.cwd, "safe.ts"), "target\n");
    await f.git("add", "--", "safe.ts");
    await f.git("commit", "-m", "safe target");
    if (kind !== "revert") await f.git("checkout", "main");
    f.developer();
    const result = await f.execute(operation(kind));
    expect(result.outcome).toBe("completed");
    expect(f.mutations.length).toBeGreaterThan(0);
    expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe(
      kind === "mixed" || kind === "revert" ? "base\n" : "target\n",
    );
  },
  60000,
);
test("soft reset remains ref-only and Owner hard reset retains protected restoration", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=owner\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "owner");
  const target = (await f.git("rev-parse", "HEAD")).trim();
  await f.git("checkout", "main");
  const index = await f.git("ls-files", "--stage");
  const file = await readFile(path.join(f.cwd, "safe.ts"));
  f.developer();
  await f.execute({ kind: "reset", mode: "soft", ref: "target", confirm: true });
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(target);
  expect(await f.git("ls-files", "--stage")).toBe(index);
  expect(await readFile(path.join(f.cwd, "safe.ts"))).toEqual(file);
  expect(existsSync(path.join(f.cwd, ".env"))).toBe(false);
  f.owner();
  await f.execute({ kind: "reset", mode: "hard", ref: "target", confirm: true });
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=owner\n");
}, 60000);
test("rebase admits intermediate changes rather than only a final tree that cancels protected bytes", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=transient\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "transient add");
  await f.git("rm", "--", ".env");
  await f.git("commit", "-m", "transient delete");
  await f.git("checkout", "-b", "target", f.base);
  await writeFile(path.join(f.cwd, "other.ts"), "onto\n");
  await f.git("add", "--", "other.ts");
  await f.git("commit", "-m", "onto");
  await f.git("checkout", "main");
  f.developer();
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "rebase", ref: "target" })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(await f.fingerprint()).toEqual(before);
  expect(f.mutations).toEqual([]);
}, 60000);
test("unmanaged merge continuation/abort deny protected staged or restore paths while Owner abort remains", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=base\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "base secret");
  const branchBase = (await f.git("rev-parse", "HEAD")).trim();
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=theirs\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "target");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=ours\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "main");
  await f.git("merge", "--no-edit", "target").catch(() => {});
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=resolved\n");
  await f.git("add", "--", ".env");
  f.developer();
  const before = await f.fingerprint();
  for (const kind of ["continue", "abort"] as const)
    await expect(
      f.execute({
        kind,
        operation: "merge",
        ...(kind === "abort" ? { confirm: true as const } : {}),
      }),
    ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(await f.fingerprint()).toEqual(before);
  expect(f.mutations).toEqual([]);
  f.owner();
  await f.execute({ kind: "abort", operation: "merge", confirm: true });
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=ours\n");
  expect(branchBase).not.toBe((await f.git("rev-parse", "HEAD")).trim());
}, 90000);
test("safe unmanaged merge continuation commits only admitted staged paths", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, "safe.ts"), "theirs\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "target");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "safe.ts"), "ours\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "ours");
  await f.git("merge", "--no-edit", "target").catch(() => {});
  await writeFile(path.join(f.cwd, "safe.ts"), "resolved\n");
  await f.git("add", "--", "safe.ts");
  f.developer();
  const result = await f.execute({ kind: "continue", operation: "merge" });
  expect(result.snapshot.inProgress).toBeNull();
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("resolved\n");
}, 60000);
test("private marker binding and final admission reject edited sequencer/ref facts and live revocation", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, "safe.ts"), "target\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "target");
  await f.git("checkout", "main");
  f.developer();
  const original = await f.snapshot();
  await writeFile(path.join(f.cwd, ".git", "MERGE_HEAD"), original.head! + "\n");
  await expect(
    f.execute({ kind: "reset", mode: "mixed", ref: "target", confirm: true }, original),
  ).rejects.toThrow("GIT_TOOLS_STALE_STATE");
  expect(f.mutations).toEqual([]);
  await rm(path.join(f.cwd, ".git", "MERGE_HEAD"));
  const fresh = await f.snapshot();
  f.barrier(async () => {
    await f.git("branch", "--force", "target", f.base);
  });
  await expect(f.execute({ kind: "merge", ref: "target" }, fresh)).rejects.toThrow(
    "GIT_TOOLS_STALE_STATE",
  );
  expect(f.mutations).toEqual([]);
  await f.git(
    "branch",
    "--force",
    "target",
    (await f.git("reflog", "show", "target", "--format=%H")).trim().split("\n")[1]!,
  );
  const current = await f.snapshot();
  f.barrier(async () => f.revoke());
  await expect(f.execute({ kind: "merge", ref: "target" }, current)).rejects.toThrow(
    "GIT_TOOLS_DENIED",
  );
  expect(f.mutations).toEqual([]);
}, 90000);

test.each(["merge", "cherryPick"] as const)(
  "current-side protected directory relocation is admitted before %s dispatch",
  async (kind) => {
    const f = await fixture();
    await f.git("config", "merge.directoryRenames", "true");
    await mkdir(path.join(f.cwd, "src"));
    await writeFile(path.join(f.cwd, "src", "base.ts"), "base source\n");
    await f.git("add", "--", "src/base.ts");
    await f.git("commit", "-m", "shared directory");
    await f.git("checkout", "-b", "target");
    await writeFile(path.join(f.cwd, "src", "new.ts"), "incoming\n");
    await f.git("add", "--", "src/new.ts");
    await f.git("commit", "-m", "incoming file");
    await f.git("checkout", "main");
    await f.git("mv", "--", "src", ".env-private");
    await f.git("commit", "-m", "owner directory move");
    // Keep the safe historical source's parent present; denial must be the actual
    // projected protected destination, not an incidental absent-parent refusal.
    await mkdir(path.join(f.cwd, "src"));
    f.developer();
    const before = await f.fingerprint();
    await expect(f.execute({ kind, ref: "target" })).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
    expect(f.historicalPaths).toContain(".env-private/new.ts");
    expect(f.mutations).toEqual([]);
    expect(await f.fingerprint()).toEqual(before);
    expect(existsSync(path.join(f.cwd, ".env-private", "new.ts"))).toBe(false);
  },
  60000,
);

test.each(["merge", "cherryPick"] as const)(
  "current-side safe directory relocation remains supported by %s",
  async (kind) => {
    const f = await fixture();
    await f.git("config", "merge.directoryRenames", "true");
    await mkdir(path.join(f.cwd, "src"));
    await writeFile(path.join(f.cwd, "src", "base.ts"), "base source\n");
    await f.git("add", "--", "src/base.ts");
    await f.git("commit", "-m", "shared directory");
    await f.git("checkout", "-b", "target");
    await writeFile(path.join(f.cwd, "src", "new.ts"), "incoming\n");
    await f.git("add", "--", "src/new.ts");
    await f.git("commit", "-m", "incoming file");
    await f.git("checkout", "main");
    await f.git("mv", "--", "src", "lib");
    await f.git("commit", "-m", "safe directory move");
    await mkdir(path.join(f.cwd, "src"));
    f.developer();
    const result = await f.execute({ kind, ref: "target" });
    expect(result.outcome).toBe("completed");
    expect(f.historicalPaths).toContain("lib/new.ts");
    expect(await readFile(path.join(f.cwd, "lib", "new.ts"), "utf8")).toBe("incoming\n");
  },
  60000,
);

test("revert proves current-side relocated deletion instead of only the old safe path", async () => {
  const f = await fixture();
  await f.git("config", "merge.directoryRenames", "true");
  await mkdir(path.join(f.cwd, "src"));
  await writeFile(path.join(f.cwd, "src", "base.ts"), "base source\n");
  await f.git("add", "--", "src/base.ts");
  await f.git("commit", "-m", "shared directory");
  await writeFile(path.join(f.cwd, "src", "new.ts"), "incoming\n");
  await f.git("add", "--", "src/new.ts");
  await f.git("commit", "-m", "selected addition");
  await f.git("branch", "target");
  await f.git("mv", "--", "src", ".env-private");
  await f.git("commit", "-m", "owner directory move");
  await mkdir(path.join(f.cwd, "src"));
  f.developer();
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "revert", ref: "target" })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(f.historicalPaths).toContain(".env-private/new.ts");
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
}, 60000);

test("incoming-side directory rename includes relocation of the current branch addition", async () => {
  const f = await fixture();
  await f.git("config", "merge.directoryRenames", "true");
  await mkdir(path.join(f.cwd, "src"));
  await writeFile(path.join(f.cwd, "src", "base.ts"), "base source\n");
  await f.git("add", "--", "src/base.ts");
  await f.git("commit", "-m", "shared directory");
  await f.git("checkout", "-b", "target");
  await f.git("mv", "--", "src", ".env-private");
  await f.git("commit", "-m", "owner incoming directory move");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "src", "new.ts"), "current addition\n");
  await f.git("add", "--", "src/new.ts");
  await f.git("commit", "-m", "current addition");
  f.developer();
  const current = await f.snapshot();
  const markers = await readCompoundMarkers(path.join(f.cwd, ".git"));
  const plan = await planCompoundPaths({ kind: "merge", ref: "target" }, current, markers, {
    git: (args) => f.git(...args),
  });
  expect(plan.paths).toContain(".env-private/new.ts");
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "merge", ref: "target" }, current)).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
}, 60000);

test("an unrelated safe incoming file is not blocked by the current protected directory rename", async () => {
  const f = await fixture();
  await f.git("config", "merge.directoryRenames", "true");
  await mkdir(path.join(f.cwd, "src"));
  await writeFile(path.join(f.cwd, "src", "base.ts"), "base source\n");
  await f.git("add", "--", "src/base.ts");
  await f.git("commit", "-m", "shared directory");
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, "unrelated.ts"), "safe unrelated\n");
  await f.git("add", "--", "unrelated.ts");
  await f.git("commit", "-m", "unrelated");
  await f.git("checkout", "main");
  await f.git("mv", "--", "src", ".env-private");
  await f.git("commit", "-m", "owner directory move");
  f.developer();
  const result = await f.execute({ kind: "merge", ref: "target" });
  expect(result.outcome).toBe("completed");
  expect(await readFile(path.join(f.cwd, "unrelated.ts"), "utf8")).toBe("safe unrelated\n");
  expect(f.historicalPaths.every((name) => !name.startsWith(".env-private/"))).toBe(true);
}, 60000);

test("unmanaged rebase continuation admits every pending commit before consuming a safe resolution", async () => {
  const f = await fixture();
  await f.git("config", "core.editor", "true");
  await writeFile(path.join(f.cwd, "safe.ts"), "local\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "local conflicting step");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=pending\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "owner pending protected step");
  await f.git("checkout", "-b", "target", f.base);
  await writeFile(path.join(f.cwd, "safe.ts"), "onto\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "onto conflicting change");
  await f.git("checkout", "main");
  await f.git("rebase", "--merge", "target").catch(() => {});
  expect(await readFile(path.join(f.cwd, ".git/rebase-merge/git-rebase-todo"), "utf8")).toMatch(
    /pick /,
  );
  expect(existsSync(path.join(f.cwd, ".env"))).toBe(false);
  await writeFile(path.join(f.cwd, "safe.ts"), "resolved\n");
  await f.git("add", "--", "safe.ts");
  f.developer();
  const before = await f.fingerprint();
  const todo = await readFile(path.join(f.cwd, ".git/rebase-merge/git-rebase-todo"));
  await expect(f.execute({ kind: "continue", operation: "rebase" })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(f.historicalPaths).toContain(".env");
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
  expect(await readFile(path.join(f.cwd, ".git/rebase-merge/git-rebase-todo"))).toEqual(todo);
}, 60000);

test("safe unmanaged rebase continuation retains actual pending-step execution", async () => {
  const f = await fixture();
  await f.git("config", "core.editor", "true");
  await writeFile(path.join(f.cwd, "safe.ts"), "local\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "local");
  await writeFile(path.join(f.cwd, "later.ts"), "later\n");
  await f.git("add", "--", "later.ts");
  await f.git("commit", "-m", "later");
  await f.git("checkout", "-b", "target", f.base);
  await writeFile(path.join(f.cwd, "safe.ts"), "onto\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "onto");
  await f.git("checkout", "main");
  await f.git("rebase", "--merge", "target").catch(() => {});
  await writeFile(path.join(f.cwd, "safe.ts"), "resolved\n");
  await f.git("add", "--", "safe.ts");
  f.developer();
  const result = await f.execute({ kind: "continue", operation: "rebase" });
  expect(result.snapshot.inProgress).toBeNull();
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("resolved\n");
  expect(await readFile(path.join(f.cwd, "later.ts"), "utf8")).toBe("later\n");
  expect(f.historicalPaths).toContain("later.ts");
}, 60000);

test("unmanaged rebase abort admits actual autostash restoration and preserves Owner recovery", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=base\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "owner secret base");
  const base = (await f.git("rev-parse", "HEAD")).trim();
  await writeFile(path.join(f.cwd, "safe.ts"), "local\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "local");
  await f.git("checkout", "-b", "target", base);
  await writeFile(path.join(f.cwd, "safe.ts"), "onto\n");
  await f.git("add", "--", "safe.ts");
  await f.git("commit", "-m", "onto");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=dirty-owner\n");
  await f.git("rebase", "--merge", "--autostash", "target").catch(() => {});
  const autostash = await readFile(path.join(f.cwd, ".git/rebase-merge/autostash"));
  expect(autostash.toString().trim()).toMatch(/^[a-f0-9]{40,64}$/);
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=base\n");
  f.developer();
  const before = await f.fingerprint();
  await expect(f.execute({ kind: "abort", operation: "rebase", confirm: true })).rejects.toThrow(
    "GIT_TOOLS_PATH_DENIED",
  );
  expect(f.historicalPaths).toContain(".env");
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
  expect(await readFile(path.join(f.cwd, ".git/rebase-merge/autostash"))).toEqual(autostash);
  f.owner();
  await f.execute({ kind: "abort", operation: "rebase", confirm: true });
  expect(await readFile(path.join(f.cwd, ".env"), "utf8")).toBe("SYNTHETIC_SECRET=dirty-owner\n");
  expect(await readFile(path.join(f.cwd, "safe.ts"), "utf8")).toBe("local\n");
}, 60000);

test.each([true, false])(
  "root cherry-pick uses actual root names with protected=%s",
  async (protectedPath) => {
    const f = await fixture();
    await f.git("checkout", "--orphan", "root-target");
    await f.git("rm", "-r", "-f", "--", ".");
    const name = protectedPath ? ".env" : "root.ts";
    await writeFile(path.join(f.cwd, name), "root value\n");
    await f.git("add", "--", name);
    await f.git("commit", "-m", "actual root");
    await f.git("checkout", "main");
    f.developer();
    const before = await f.fingerprint();
    if (protectedPath) {
      await expect(f.execute({ kind: "cherryPick", ref: "root-target" })).rejects.toThrow(
        "GIT_TOOLS_PATH_DENIED",
      );
      expect(f.mutations).toEqual([]);
      expect(await f.fingerprint()).toEqual(before);
    } else {
      const result = await f.execute({ kind: "cherryPick", ref: "root-target" });
      expect(result.outcome).toBe("completed");
      expect(await readFile(path.join(f.cwd, name), "utf8")).toBe("root value\n");
    }
  },
  60000,
);

test("merge cherry-pick admission follows the actual selected mainline parent", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await writeFile(path.join(f.cwd, ".env"), "SYNTHETIC_SECRET=merge\n");
  await f.git("add", "--", ".env");
  await f.git("commit", "-m", "owner secret");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "main-only.ts"), "main only\n");
  await f.git("add", "--", "main-only.ts");
  await f.git("commit", "-m", "main side");
  await f.git("merge", "--no-ff", "--no-edit", "target");
  await f.git("branch", "selected-merge");
  await f.git("checkout", "-b", "recipient", f.base);
  f.developer();
  const before = await f.fingerprint();
  await expect(
    f.execute({ kind: "cherryPick", ref: "selected-merge", mainline: 1 }),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
  const result = await f.execute({ kind: "cherryPick", ref: "selected-merge", mainline: 2 });
  expect(result.outcome).toBe("completed");
  expect(await readFile(path.join(f.cwd, "main-only.ts"), "utf8")).toBe("main only\n");
  expect(existsSync(path.join(f.cwd, ".env"))).toBe(false);
}, 60000);

test("compound current path admission rejects an actual junction escaping the registered repository", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await mkdir(path.join(f.cwd, "nested"));
  await writeFile(path.join(f.cwd, "nested/file.ts"), "target\n");
  await f.git("add", "--", "nested/file.ts");
  await f.git("commit", "-m", "target");
  await f.git("checkout", "main");
  const foreign = path.join(f.root, "foreign");
  await mkdir(foreign);
  await writeFile(path.join(foreign, "file.ts"), "foreign unchanged\n");
  await symlink(
    foreign,
    path.join(f.cwd, "nested"),
    process.platform === "win32" ? "junction" : "dir",
  );
  f.developer();
  const before = await f.fingerprint();
  await expect(
    f.execute({ kind: "reset", mode: "hard", ref: "target", confirm: true }),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(f.mutations).toEqual([]);
  expect(await f.fingerprint()).toEqual(before);
  expect(await readFile(path.join(foreign, "file.ts"), "utf8")).toBe("foreign unchanged\n");
}, 60000);

test("hard reset declines Developer file-to-directory traversal and retains Owner obstruction recovery", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "target");
  await mkdir(path.join(f.cwd, "nested"));
  await writeFile(path.join(f.cwd, "nested/file.ts"), "target\n");
  await f.git("add", "--", "nested/file.ts");
  await f.git("commit", "-m", "target");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "nested"), "untracked obstruction\n");
  f.developer();
  const before = await f.fingerprint();
  await expect(
    f.execute({ kind: "reset", mode: "hard", ref: "target", confirm: true }),
  ).rejects.toThrow("GIT_TOOLS_PATH_DENIED");
  expect(await f.fingerprint()).toEqual(before);
  expect(await readFile(path.join(f.cwd, "nested"), "utf8")).toBe("untracked obstruction\n");
  expect(f.mutations).toEqual([]);
  f.owner();
  const result = await f.execute({ kind: "reset", mode: "hard", ref: "target", confirm: true });
  expect(result.outcome).toBe("completed");
  expect(await readFile(path.join(f.cwd, "nested/file.ts"), "utf8")).toBe("target\n");
}, 60000);
