import { afterEach, expect, test } from "vitest";
import { createHash, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { mkdir, realpath, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { GitToolsSnapshot, GitToolsOperation } from "@getpaseo/protocol/git-tools";
import type { GitReplayState } from "@getpaseo/protocol/git-replay";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { assertDeveloperHistoricalSourceAccess } from "../../../server/file-explorer/service.js";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";
import { ReplayRuntime, type ReplayRuntimePorts, type ReplayContext } from "./replay-runtime.js";
import { ReplayJournal } from "./replay-journal.js";
import type { GitReplayStep } from "@getpaseo/protocol/git-replay";
import { GitToolsService } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const require = createRequire(import.meta.url);
const fixtures: { root: string; signal: AbortController; runtimes: ReplayRuntime[] }[] = [];
const services: GitToolsService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.dispose()));
  for (const ownedFixture of fixtures.splice(0)) {
    ownedFixture.signal.abort();
    await Promise.all(ownedFixture.runtimes.map((runtime) => runtime.dispose()));
    await removeTempDir(ownedFixture.root);
  }
});

test("private Save and Discard preserve Git bytes without legacy refresh and reject stale or denied Save", async () => {
  const f = await fixture();
  let allowed = true;
  let invalidations = 0;
  let statusChecks = 0;
  let gitDirDiscoveries = 0;
  let pinnedMarkerDiscoveries = 0;
  let commonDirAdmissions = 0;
  let rootAdmissions = 0;
  const service = new GitToolsService({
    replayHome: f.home,
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd: f.cwd, repositoryRoot: f.cwd }),
    trustedReplayRuntime: f.ports.trustedRuntime,
    runGit: async (args, options) => {
      if (args.includes("status")) statusChecks++;
      if (args.includes("--absolute-git-dir")) {
        if (options.envOverlay?.GIT_DIR) pinnedMarkerDiscoveries++;
        else gitDirDiscoveries++;
      }
      if (args.includes("--git-common-dir")) commonDirAdmissions++;
      if (args.includes("--show-toplevel")) rootAdmissions++;
      return runGitCommand(args, options);
    },
    invalidate: async () => {
      invalidations++;
      throw new Error("PRIVATE_PLAN_MUST_NOT_REFRESH_GIT");
    },
  });
  services.push(service);
  const before = await f.git("rev-parse", "HEAD", "HEAD^{tree}");
  const index = await f.git("ls-files", "--stage");
  const files = await Promise.all(
    ["a.txt", "one.txt", "two.txt"].map((p) => readFile(path.join(f.cwd, p))),
  );
  const preview = await service.read("w", { kind: "replayPreview", upstream: "base" });
  if (!("previewId" in preview)) throw new Error("PREVIEW_REQUIRED");
  const operation: GitToolsOperation = {
    kind: "replayPlanSave",
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps: preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
  };
  const snapshot = (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const journal = path.join(f.home, "git-tools-replay");
  expect(existsSync(journal)).toBe(false);
  await expect(service.execute("w", operation, snapshot.head, "stale")).rejects.toMatchObject({
    code: "GIT_TOOLS_STALE_STATE",
  });
  expect(existsSync(journal)).toBe(false);
  allowed = false;
  await expect(
    service.execute("w", operation, snapshot.head, snapshot.stateToken),
  ).rejects.toMatchObject({ code: "GIT_TOOLS_DENIED" });
  expect(existsSync(journal)).toBe(false);
  allowed = true;
  const checksBeforeSave = statusChecks;
  const discoveryBeforeSave = gitDirDiscoveries;
  const markerBeforeSave = pinnedMarkerDiscoveries;
  const commonBeforeSave = commonDirAdmissions;
  const rootBeforeSave = rootAdmissions;
  const saved = await service.execute("w", operation, snapshot.head, snapshot.stateToken);
  expect(statusChecks - checksBeforeSave).toBe(10); // Both status observations in each of all five full snapshots.
  // Replay authorization repeatedly resolves live metadata. Only the pinned
  // marker rediscovery is redundant; every admission retains its full triplet.
  expect(pinnedMarkerDiscoveries - markerBeforeSave).toBe(0);
  const liveAdmissions = gitDirDiscoveries - discoveryBeforeSave;
  expect(liveAdmissions).toBeGreaterThan(2);
  expect(commonDirAdmissions - commonBeforeSave).toBe(liveAdmissions);
  expect(rootAdmissions - rootBeforeSave).toBe(liveAdmissions);
  expect(saved.replay?.phase).toBe("planned");
  expect(saved.replay?.plan).toBeDefined();
  const inspected = (await service.read("w", { kind: "replayInspect" })) as GitReplayState;
  expect(inspected.plan?.planId).toBe(saved.replay?.plan?.planId);
  const plan = saved.replay!.plan!;
  const discarded = await service.execute(
    "w",
    { kind: "replayDiscard", planId: plan.planId, revision: plan.revision, confirm: true },
    saved.snapshot.head,
    saved.snapshot.stateToken,
  );
  expect(discarded.replay?.plan).toBeUndefined();
  expect(discarded.replay?.phase).toBe("none");
  expect(invalidations).toBe(0);
  expect(await f.git("rev-parse", "HEAD", "HEAD^{tree}")).toBe(before);
  expect(await f.git("ls-files", "--stage")).toBe(index);
  expect(
    await Promise.all(["a.txt", "one.txt", "two.txt"].map((p) => readFile(path.join(f.cwd, p)))),
  ).toEqual(files);
}, 120000);

test("inspection drains admitted readiness on snapshot failure and blocks late or initial authority loss", async () => {
  const f = await fixture();
  const context = await f.context();
  const descriptor = await f.ports.trustedRuntime();
  let entered!: () => void;
  let release!: () => void;
  const readinessEntered = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const readinessReleased = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.ports.trustedRuntime = async () => {
    entered();
    await readinessReleased;
    return descriptor;
  };
  f.ports.snapshot = async () => {
    throw new Error("TEST_SNAPSHOT_FAILURE");
  };
  let settled = false;
  const inspection = f.runtime.inspect(context);
  void inspection.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
      return undefined;
    },
  );
  await readinessEntered;
  expect(settled).toBe(false);
  release();
  await expect(inspection).rejects.toThrow("TEST_SNAPSHOT_FAILURE");
  expect(settled).toBe(true);

  const late = await fixture();
  const lateContext = await late.context();
  const originalSnapshot = late.ports.snapshot;
  late.ports.snapshot = async (ctx) => {
    const snapshot = await originalSnapshot(ctx);
    late.deny();
    return snapshot;
  };
  await expect(late.runtime.inspect(lateContext)).rejects.toThrow("GIT_TOOLS_DENIED");
  let launched = false;
  late.ports.snapshot = async () => {
    launched = true;
    throw new Error("MUST_NOT_LAUNCH");
  };
  const commands = late.gitCalls.length;
  await expect(late.runtime.inspect(lateContext)).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(launched).toBe(false);
  expect(late.gitCalls).toHaveLength(commands);
}, 60000);

test("actual Stage retains legacy refresh, private Save remains available and public replay Start is denied", async () => {
  const f = await fixture();
  let invalidations = 0;
  const service = new GitToolsService({
    replayHome: f.home,
    authorize: async (id) => id === "w",
    resolveWorkspace: async () => ({ cwd: f.cwd, repositoryRoot: f.cwd }),
    trustedReplayRuntime: f.ports.trustedRuntime,
    invalidate: async () => {
      invalidations++;
    },
  });
  services.push(service);
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  await writeFile(path.join(f.cwd, "a.txt"), "selected stage\n");
  const initial = await snapshot();
  await service.execute("w", { kind: "stage", paths: ["a.txt"] }, initial.head, initial.stateToken);
  expect(invalidations).toBe(1);
  expect((await f.git("show", ":a.txt")).trim()).toBe("selected stage");
  await f.git("reset", "--hard", "HEAD"); // Owned disposable fixture only, restore clean replay input.
  const preview = await service.read("w", { kind: "replayPreview", upstream: "base" });
  if (!("previewId" in preview)) throw new Error("PREVIEW_REQUIRED");
  const clean = await snapshot();
  const saved = await service.execute(
    "w",
    {
      kind: "replayPlanSave",
      previewId: preview.previewId,
      previewToken: preview.previewToken,
      steps: preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
    },
    clean.head,
    clean.stateToken,
  );
  expect(invalidations).toBe(1);
  const plan = saved.replay!.plan!;
  const beforeDeniedStart = {
    refs: await f.git("show-ref"),
    head: await f.git("rev-parse", "HEAD", "HEAD^{tree}"),
    index: await readFile(path.join(f.cwd, ".git", "index")),
    files: await Promise.all(
      ["a.txt", "one.txt", "two.txt"].map((name) => readFile(path.join(f.cwd, name))),
    ),
  };
  await expect(
    service.execute(
      "w",
      { kind: "replayStart", planId: plan.planId, revision: plan.revision, confirm: true },
      saved.snapshot.head,
      saved.snapshot.stateToken,
    ),
  ).rejects.toMatchObject({ code: "GIT_TOOLS_UNSUPPORTED" });
  expect(invalidations).toBe(1);
  expect(service.replayRuntimeAvailable()).toBe(false);
  expect(await service.refreshReplayReadiness()).toBe(false);
  expect(await f.git("show-ref")).toBe(beforeDeniedStart.refs);
  expect(await f.git("rev-parse", "HEAD", "HEAD^{tree}")).toBe(beforeDeniedStart.head);
  expect(await readFile(path.join(f.cwd, ".git", "index"))).toEqual(beforeDeniedStart.index);
  expect(
    await Promise.all(
      ["a.txt", "one.txt", "two.txt"].map((name) => readFile(path.join(f.cwd, name))),
    ),
  ).toEqual(beforeDeniedStart.files);
  const retained = (await service.read("w", { kind: "replayInspect" })) as GitReplayState;
  expect(retained.phase).toBe("planned");
  expect(retained.plan?.planId).toBe(plan.planId);
  expect(retained.plan?.revision).toBe(plan.revision);
  expect(invalidations).toBe(1);
}, 120000);
async function fixture() {
  const root = await realpath(
    await createTempDir("amble-replay ' runtime-", { cleanup: "manual" }),
  );
  const cwd = path.join(root, "repo");
  const home = path.join(root, "private");
  await mkdir(cwd);
  await mkdir(home, { mode: 0o700 });
  const signal = new AbortController();
  const owned = { root, signal, runtimes: [] as ReplayRuntime[] };
  fixtures.push(owned);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  const createCommit = async (name: string) => {
    await git("add", "--all");
    await git("commit", "-m", name);
    return (await git("rev-parse", "HEAD")).trim();
  };
  await writeFile(path.join(cwd, "a.txt"), "base\n");
  const base = await createCommit("base");
  await git("branch", "base", base);
  await writeFile(path.join(cwd, "one.txt"), "one\n");
  const first = await createCommit("one");
  await writeFile(path.join(cwd, "two.txt"), "two\n");
  const second = await createCommit("two");
  const gitDir = await realpath(path.join(cwd, ".git"));
  const identity = { workspaceId: "w", cwd, gitDir, common: gitDir };
  const entryPoint = path.join(root, "trusted ' editor.mjs");
  const source = pathToFileURL(
    path.resolve("src/features/workspaces/git-tools/replay-editor-entry.ts"),
  ).href;
  const wrapper = `import {runReplayEditor} from ${JSON.stringify(source)};\nawait runReplayEditor(process.argv[2],process.argv[3]).catch(error=>{process.stderr.write(error.message+'\\n');process.exitCode=1;});\n`;
  await writeFile(entryPoint, wrapper, { mode: 0o600 });
  const loader = await realpath(require.resolve("tsx"));
  const runtimeDescriptor = {
    entryPoint,
    entryPointHash: createHash("sha256").update(wrapper).digest("hex"),
    loader: {
      path: loader,
      hash: createHash("sha256")
        .update(await readFile(loader))
        .digest("hex"),
    },
  };
  let allowed = true;
  let unavailable = false;
  let rejectCheckpoint: string | undefined;
  const mutations: string[][] = [];
  const gitCalls: string[][] = [];
  const checkpoints: string[] = [];
  const journal = new ReplayJournal(home, async (file, value) => {
    const envelope = value as { records: { phase: string }[] };
    const phase = envelope.records.at(-1)?.phase ?? "cleared";
    checkpoints.push(phase);
    if (phase === rejectCheckpoint) throw new Error("TEST_WRITE_FAILURE");
    await writeJsonFileAtomic(file, value);
  });
  const snapshot = async (): Promise<GitToolsSnapshot> => {
    const head = (await git("rev-parse", "HEAD")).trim();
    const raw = await git("status", "--porcelain=v1", "-z");
    const branch =
      (await git("symbolic-ref", "--quiet", "--short", "HEAD").catch(() => "")).trim() || null;
    const files = raw
      .split("\0")
      .filter(Boolean)
      .map((row) => ({
        path: row.slice(3),
        indexStatus: row[0]!,
        workingStatus: row[1]!,
        conflict: ["UU", "AA", "DD", "AU", "UA", "DU", "UD"].includes(row.slice(0, 2)),
      }));
    const inProgress = existsSync(path.join(gitDir, "rebase-merge")) ? ("rebase" as const) : null;
    return {
      workspaceId: "w",
      head,
      branch,
      stateToken: createHash("sha256")
        .update(head + raw + String(inProgress))
        .digest("hex"),
      files,
      stagedCount: files.filter(
        (file) => file.indexStatus !== " " && file.indexStatus !== "?" && !file.conflict,
      ).length,
      branches: [],
      stashes: [],
      tags: [],
      remotes: [],
      history: [],
      reflog: [],
      inProgress,
    };
  };
  const ports: ReplayRuntimePorts = {
    home,
    signal: signal.signal,
    maxBytes: 1048576,
    journal,
    sanitizeMetadata: (text) => text,
    authorize: async (context) => {
      if (
        !allowed ||
        signal.signal.aborted ||
        context.workspaceId !== "w" ||
        context.cwd !== cwd ||
        context.gitDir !== gitDir
      )
        throw new Error("GIT_TOOLS_DENIED");
    },
    authorizePath: async (_context, p) => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
      await assertDeveloperHistoricalSourceAccess({ root: cwd, relativePath: p });
    },
    snapshot: async () => snapshot(),
    trustedRuntime: async () => {
      if (unavailable) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
      return runtimeDescriptor;
    },
    git: async (_context, args, options) => {
      gitCalls.push(args);
      if (options?.write) mutations.push(args);
      let result;
      try {
        result = await runGitCommand(args, {
          cwd,
          input: options?.input,
          envOverlay: options?.env ? { ...options.env } : undefined,
          signal: signal.signal,
          ownProcessTree: !!options?.write,
          maxOutputBytes: options?.maxBytes ?? 1048576,
        });
      } catch (error) {
        const fixedEditorCodes =
          error instanceof Error
            ? [...new Set(error.message.match(/\bGIT_TOOLS_EDITOR_[A-Z_]+\b/g) ?? [])]
            : [];
        if (fixedEditorCodes.length)
          process.stdout.write(JSON.stringify({ operation: args[0], fixedEditorCodes }) + "\n");
        throw error;
      }
      if (result.truncated) throw new Error("GIT_TOOLS_OUTPUT_LIMIT");
      return result.stdout;
    },
  };
  const make = () => {
    const runtime = new ReplayRuntime(ports);
    owned.runtimes.push(runtime);
    return runtime;
  };
  const runtime = make();
  const context = async (): Promise<ReplayContext> => ({
    ...identity,
    stateToken: (await snapshot()).stateToken,
  });
  const save = async (
    steps?: (commits: { commitId: string }[]) => GitReplayStep[],
    onto?: string,
  ) => {
    const ctx = await context();
    const preview = await runtime.preview(ctx, { upstream: "base", onto });
    return runtime.execute(ctx, {
      kind: "replayPlanSave",
      previewId: preview.previewId,
      previewToken: preview.previewToken,
      steps: steps
        ? steps(preview.commits)
        : preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
    });
  };
  const start = async (state: GitReplayState) =>
    runtime.execute(await context(), {
      kind: "replayStart",
      planId: state.plan!.planId,
      revision: state.plan!.revision,
      confirm: true,
    });
  const guard = (state: GitReplayState) => ({
    planId: state.plan!.planId,
    revision: state.plan!.revision,
    operationId: state.operationId!,
    operationRevision: state.operationRevision!,
  });
  const stage = async (owner: ReplayRuntime, paths: string[]) =>
    owner.withAuthorizedIndexChange(await context(), paths, () => git("add", "--", ...paths));
  return {
    root,
    cwd,
    home,
    git,
    commit: createCommit,
    base,
    first,
    second,
    journal,
    runtime,
    make,
    ports,
    entryPoint,
    context,
    save,
    start,
    guard,
    snapshot,
    stage,
    mutations,
    gitCalls,
    checkpoints,
    unavailable: () => {
      unavailable = true;
    },
    deny: () => {
      allowed = false;
    },
    rejectCheckpoint: (phase: string) => {
      rejectCheckpoint = phase;
    },
  };
}

test("actual saved reorder/reword plan changes no Git until Start and retains durable recovery ref", async () => {
  const f = await fixture();
  const saved = await f.save((commits) => [
    { kind: "pick", commitId: commits[1]!.commitId },
    {
      kind: "reword",
      commitId: commits[0]!.commitId,
      summary: "Changed ' summary",
      body: "Body\nkept",
    },
  ]);
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(f.second);
  expect(f.mutations).toEqual([]);
  const result = await f.start(saved);
  expect(result.phase).toBe("completed");
  expect(result.recovery).toBeDefined();
  expect((await f.git("rev-parse", `refs/heads/${result.recovery!.name}`)).trim()).toBe(f.second);
  expect((await f.git("log", "--format=%s", "base..HEAD")).trim().split("\n")).toEqual([
    "Changed ' summary",
    "two",
  ]);
  expect(await readFile(path.join(f.cwd, "one.txt"), "utf8")).toBe("one\n");
  expect(await readFile(path.join(f.cwd, "two.txt"), "utf8")).toBe("two\n");
  expect(f.checkpoints.slice(1, 4)).toEqual(["ref-intent", "ref-created", "rewrite-intent"]);
}, 60000);

test("actual edit pause survives fresh owner inspection and explicit staged amend/continue", async () => {
  const f = await fixture();
  const saved = await f.save((commits) => [
    { kind: "edit", commitId: commits[0]!.commitId },
    { kind: "pick", commitId: commits[1]!.commitId },
  ]);
  const paused = await f.start(saved);
  expect(paused.phase).toBe("edit");
  const restarted = f.make();
  const state = await restarted.inspect(await f.context(), saved.plan!.planId);
  expect(state.phase).toBe("edit");
  expect(state.operationRevision).not.toBe(paused.operationRevision);
  await writeFile(path.join(f.cwd, "one.txt"), "edited\n");
  await f.stage(restarted, ["one.txt"]);
  const latest = await restarted.inspect(await f.context(), saved.plan!.planId);
  expect(latest.allowedActions).not.toContain("continue");
  const edited = await restarted.execute(await f.context(), {
    kind: "replayEditCommit",
    ...f.guard(latest),
    summary: "Edited",
    confirm: true,
  });
  expect(edited.phase).toBe("edit");
  const completed = await restarted.execute(await f.context(), {
    kind: "replayContinue",
    ...f.guard(edited),
  });
  expect(completed.phase).toBe("completed");
  expect(await readFile(path.join(f.cwd, "one.txt"), "utf8")).toBe("edited\n");
}, 60000);

test("readiness and durable intent failures launch no recovery ref or rewrite", async () => {
  const f = await fixture();
  const saved = await f.save();
  f.unavailable();
  await expect(f.start(saved)).rejects.toThrow("REPLAY_ACTION_UNAVAILABLE");
  expect(f.mutations).toEqual([]);
  const g = await fixture();
  const plan = await g.save();
  g.rejectCheckpoint("ref-intent");
  await expect(g.start(plan)).rejects.toThrow("TEST_WRITE_FAILURE");
  expect(g.mutations).toEqual([]);
  expect(
    (await g.git("for-each-ref", "--format=%(refname)", "refs/heads/amble-recovery")).trim(),
  ).toBe("");
}, 60000);

test("post-ref checkpoint failure retains recorded intent and inspect never retries or resumes", async () => {
  const f = await fixture();
  const saved = await f.save();
  f.rejectCheckpoint("ref-created");
  await expect(f.start(saved)).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect(f.mutations.map((args) => args[0])).toEqual(["update-ref"]);
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(f.second);
  const state = await f.make().inspect(await f.context(), saved.plan!.planId);
  expect(state.phase).toBe("unknown-result");
  expect(state.allowedActions).not.toContain("start");
  expect(f.mutations).toHaveLength(1);
}, 60000);

test("planned discard is explicit and guarded; journal corruption and foreign workspace never launch Git", async () => {
  const f = await fixture();
  const saved = await f.save();
  await expect(
    f.runtime.execute(await f.context(), {
      kind: "replayDiscard",
      planId: saved.plan!.planId,
      revision: randomBytes(32).toString("hex"),
      confirm: true,
    }),
  ).rejects.toThrow("STALE_PLAN");
  const cleared = await f.runtime.execute(await f.context(), {
    kind: "replayDiscard",
    planId: saved.plan!.planId,
    revision: saved.plan!.revision,
    confirm: true,
  });
  expect(cleared.savedPlans).toEqual([]);
  await expect(
    f.runtime.inspect({ ...(await f.context()), workspaceId: "foreign" }),
  ).rejects.toThrow("DENIED");
  expect(f.mutations).toEqual([]);
  const savedAgain = await f.save();
  const context = await f.context();
  const file = path.join(f.home, "git-tools-replay", f.journal.binding(context) + ".json");
  const altered = JSON.parse(await readFile(file, "utf8"));
  altered.records[0].plan.steps[0].oid = "d".repeat(40);
  const bytes = Buffer.from(JSON.stringify(altered, null, 2));
  await writeFile(file, bytes);
  const beforeCalls = f.gitCalls.length;
  await expect(
    f.runtime.execute(context, {
      kind: "replayStart",
      planId: savedAgain.plan!.planId,
      revision: savedAgain.plan!.revision,
      confirm: true,
    }),
  ).rejects.toThrow("JOURNAL_CORRUPT");
  expect(f.gitCalls).toHaveLength(beforeCalls);
  expect(await readFile(file)).toEqual(bytes);
}, 60000);

test("actual squash/fixup/drop preserve selected trees and explicit final message", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "three.txt"), "three\n");
  await f.commit("three");
  await writeFile(path.join(f.cwd, "four.txt"), "four\n");
  await f.commit("four");
  const saved = await f.save((commits) => [
    { kind: "pick", commitId: commits[0]!.commitId },
    { kind: "squash", commitId: commits[1]!.commitId, summary: "Combined", body: "Exact body" },
    { kind: "fixup", commitId: commits[2]!.commitId },
    { kind: "drop", commitId: commits[3]!.commitId },
  ]);
  const result = await f.start(saved);
  expect(result.phase).toBe("completed");
  expect((await f.git("rev-list", "--count", "base..HEAD")).trim()).toBe("1");
  expect((await f.git("show", "-s", "--format=%B", "HEAD")).trim()).toBe("Combined\n\nExact body");
  expect(existsSync(path.join(f.cwd, "four.txt"))).toBe(false);
}, 60000);

test("actual conflict blocks continue, skip finishes remaining work, abort restores original head", async () => {
  for (const action of ["skip", "abort"] as const) {
    const f = await fixture();
    await f.git("checkout", "-b", "onto", "base");
    await writeFile(path.join(f.cwd, "one.txt"), "different\n");
    await f.commit("onto");
    await f.git("checkout", "main");
    const saved = await f.save(undefined, "onto");
    const paused = await f.start(saved);
    expect(paused.phase).toBe("conflicts");
    expect(paused.allowedActions).not.toContain("continue");
    await expect(
      f.runtime.execute(await f.context(), { kind: "replayContinue", ...f.guard(paused) }),
    ).rejects.toThrow("REPLAY_ACTION_UNAVAILABLE");
    const result = await f.runtime.execute(
      await f.context(),
      action === "skip"
        ? {
            kind: "replaySkip",
            ...f.guard(paused),
            commitId: paused.currentCommit!.commitId,
            confirm: true,
          }
        : { kind: "replayAbort", ...f.guard(paused), confirm: true },
    );
    expect(result.phase).toBe(action === "skip" ? "completed" : "aborted");
    if (action === "abort") expect((await f.git("rev-parse", "HEAD")).trim()).toBe(f.second);
  }
}, 90000);

test("actual became-empty stop keeps an explicit empty commit only on confirmation", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "onto", "base");
  await writeFile(path.join(f.cwd, "one.txt"), "one\n");
  await writeFile(path.join(f.cwd, "onto.txt"), "onto\n");
  await f.commit("onto");
  await f.git("checkout", "main");
  const saved = await f.save(undefined, "onto");
  const stopped = await f.start(saved);
  expect(stopped.phase).toBe("empty");
  expect(stopped.empty?.reason).toBe("became-empty");
  const result = await f.runtime.execute(await f.context(), {
    kind: "replayKeepEmpty",
    ...f.guard(stopped),
    commitId: stopped.currentCommit!.commitId,
    confirm: true,
  });
  expect(result.phase).toBe("completed");
  expect((await f.git("rev-list", "--count", "onto..HEAD")).trim()).toBe("2");
  expect((await f.git("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD~1")).trim()).toBe(
    "",
  );
}, 60000);

test("actual paused sequencer rejects exec/unknown/duplicate/reorder/kind/todo changes and missing recovery ref", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "three.txt"), "three\n");
  await f.commit("three");
  const saved = await f.save((commits) => [
    { kind: "edit", commitId: commits[0]!.commitId },
    { kind: "pick", commitId: commits[1]!.commitId },
    { kind: "pick", commitId: commits[2]!.commitId },
  ]);
  const paused = await f.start(saved);
  expect(paused.phase).toBe("edit");
  const directory = path.join(f.cwd, ".git", "rebase-merge");
  const done = await readFile(path.join(directory, "done"), "utf8");
  const todo = await readFile(path.join(directory, "git-rebase-todo"), "utf8");
  const rows = todo.split("\n").filter((line) => line && !line.startsWith("#"));
  const changes: [string, string][] = [
    ["done", done + "exec must-not-run\n"],
    ["done", done + done],
    ["done", done.replace("edit", "pick")],
    ["git-rebase-todo", "exec must-not-run\n" + todo],
    ["git-rebase-todo", "unknown command\n" + todo],
    ["git-rebase-todo", rows.toReversed().join("\n") + "\n"],
    ["git-rebase-todo", todo.replace("pick", "drop")],
  ];
  const beforeMutations = f.mutations.length;
  for (const [name, content] of changes) {
    await writeFile(path.join(directory, name), content);
    const state = await f.make().inspect(await f.context(), saved.plan!.planId);
    expect(state.phase).toBe("external-change");
    expect(state.operationRevision).toBeUndefined();
    expect(state.allowedActions).toEqual([]);
    await expect(
      f.runtime.execute(await f.context(), { kind: "replayContinue", ...f.guard(paused) }),
    ).rejects.toThrow("REPLAY_ACTION_UNAVAILABLE");
    expect(f.mutations).toHaveLength(beforeMutations);
    await writeFile(path.join(directory, "done"), done);
    await writeFile(path.join(directory, "git-rebase-todo"), todo);
  }
  await f.git("update-ref", "-d", `refs/heads/${paused.recovery!.name}`);
  const missing = await f.runtime.inspect(await f.context(), saved.plan!.planId);
  expect(missing.phase).toBe("external-change");
  expect(missing.operationRevision).toBeUndefined();
  expect(missing.recovery).toBeUndefined();
  expect(await f.runtime.ownsSequencer(await f.context())).toBe(false);
}, 90000);

test("paused staged scope rejects unrelated and protected paths before stage, and terminal index changes never gain fresh tokens", async () => {
  const f = await fixture();
  const saved = await f.save((commits) => [
    { kind: "edit", commitId: commits[0]!.commitId },
    { kind: "pick", commitId: commits[1]!.commitId },
  ]);
  const paused = await f.start(saved);
  expect(paused.phase).toBe("edit");
  await writeFile(path.join(f.cwd, "unrelated.txt"), "unrelated\n");
  await writeFile(path.join(f.cwd, ".env"), "private-secret\n");
  const originalIndex = await readFile(path.join(f.cwd, ".git", "index"));
  let launched = false;
  for (const p of ["unrelated.txt", ".env"])
    await expect(
      f.runtime.withAuthorizedIndexChange(await f.context(), [p], async () => {
        launched = true;
        await f.git("add", "--", p);
      }),
    ).rejects.toThrow();
  expect(launched).toBe(false);
  expect(await readFile(path.join(f.cwd, ".git", "index"))).toEqual(originalIndex);
  await f.git("add", "--", "unrelated.txt");
  const index = await readFile(path.join(f.cwd, ".git", "index"));
  const head = (await f.git("rev-parse", "HEAD")).trim();
  const state = await f.make().inspect(await f.context(), saved.plan!.planId);
  expect(state.phase).toBe("external-change");
  expect(state.operationRevision).toBeUndefined();
  await expect(
    f.runtime.execute(await f.context(), {
      kind: "replayEditCommit",
      ...f.guard(paused),
      summary: "Must not consume unrelated index",
      confirm: true,
    }),
  ).rejects.toThrow("REPLAY_ACTION_UNAVAILABLE");
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(head);
  expect(await readFile(path.join(f.cwd, ".git", "index"))).toEqual(index);
}, 90000);

test("actual authorized conflict-path staging checkpoints resolution for explicit continue", async () => {
  const f = await fixture();
  await f.git("checkout", "-b", "onto", "base");
  await writeFile(path.join(f.cwd, "one.txt"), "different\n");
  await f.commit("onto");
  await f.git("checkout", "main");
  const saved = await f.save(undefined, "onto");
  const paused = await f.start(saved);
  expect(paused.phase).toBe("conflicts");
  await writeFile(path.join(f.cwd, "one.txt"), "resolved\n");
  await f.stage(f.runtime, ["one.txt"]);
  const ready = await f.runtime.inspect(await f.context(), saved.plan!.planId);
  expect(ready.phase).toBe("awaiting-continue");
  expect(ready.allowedActions).toContain("continue");
  const result = await f.runtime.execute(await f.context(), {
    kind: "replayContinue",
    ...f.guard(ready),
  });
  expect(result.phase).toBe("completed");
  expect(await readFile(path.join(f.cwd, "one.txt"), "utf8")).toBe("resolved\n");
  expect((await f.git("log", "--format=%s", "onto..HEAD")).trim().split("\n")).toEqual([
    "two",
    "one",
  ]);
}, 90000);

test("actual edit hook rejection retains staged bytes and never reports successful amendment", async () => {
  const f = await fixture();
  const saved = await f.save((commits) => [
    { kind: "edit", commitId: commits[0]!.commitId },
    { kind: "pick", commitId: commits[1]!.commitId },
  ]);
  const paused = await f.start(saved);
  expect(paused.phase).toBe("edit");
  await writeFile(path.join(f.cwd, "one.txt"), "edited\n");
  await f.stage(f.runtime, ["one.txt"]);
  const ready = await f.runtime.inspect(await f.context(), saved.plan!.planId);
  const head = (await f.git("rev-parse", "HEAD")).trim();
  const staged = await f.git("show", ":one.txt");
  await writeFile(path.join(f.cwd, ".git", "hooks", "pre-commit"), "#!/bin/sh\nexit 1\n", {
    mode: 0o700,
  });
  await expect(
    f.runtime.execute(await f.context(), {
      kind: "replayEditCommit",
      ...f.guard(ready),
      summary: "Rejected",
      confirm: true,
    }),
  ).rejects.toThrow("RESULT_UNKNOWN_REFRESH_REQUIRED");
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(head);
  expect(await f.git("show", ":one.txt")).toBe(staged);
  expect((await f.runtime.inspect(await f.context(), saved.plan!.planId)).phase).toBe("edit");
}, 90000);

test("paused Node replay keeps guarded Abort after editor readiness loss without an editor child", async () => {
  const f = await fixture();
  const saved = await f.save((commits) => [
    { kind: "edit", commitId: commits[0]!.commitId },
    { kind: "pick", commitId: commits[1]!.commitId },
  ]);
  const paused = await f.start(saved);
  expect(paused.phase).toBe("edit");
  await unlink(f.entryPoint);
  const state = await f.runtime.inspect(await f.context(), saved.plan!.planId);
  expect(state.runtime.available).toBe(false);
  expect(state.allowedActions).toEqual(["abort"]);
  const mutations = f.mutations.length;
  const originalGit = f.ports.git;
  let editorLaunches = 0;
  f.ports.git = async (context, args, options) => {
    if (options?.env) editorLaunches++;
    return originalGit(context, args, options);
  };
  const result = await f.runtime.execute(await f.context(), {
    kind: "replayAbort",
    ...f.guard(state),
    confirm: true,
  });
  expect(result.phase).toBe("aborted");
  expect(result.head).toBe(f.second);
  expect(editorLaunches).toBe(0);
  expect(f.mutations.slice(mutations)).toEqual([["rebase", "--abort"]]);
  expect((await f.git("rev-parse", "HEAD")).trim()).toBe(f.second);
  expect((await f.git("status", "--porcelain")).trim()).toBe("");
  expect(await readFile(path.join(f.cwd, "one.txt"), "utf8")).toBe("one\n");
  expect(await readFile(path.join(f.cwd, "two.txt"), "utf8")).toBe("two\n");
}, 90000);

test("completed managed history leaves subsequent ordinary rebase Continue and Abort reachable", async () => {
  for (const action of ["continue", "abort"] as const) {
    const f = await fixture();
    const saved = await f.save();
    const completed = await f.start(saved);
    expect(completed.phase).toBe("completed");
    await f.git("checkout", "-b", "onto", "base");
    await writeFile(path.join(f.cwd, "one.txt"), "different\n");
    await f.commit("onto");
    await f.git("checkout", "main");
    const original = (await f.git("rev-parse", "HEAD")).trim();
    await f.git("rebase", "onto").catch(() => {});
    const service = new GitToolsService({
      replayHome: f.home,
      authorize: async (id) => id === "w",
      resolveWorkspace: async () => ({ cwd: f.cwd, repositoryRoot: f.cwd }),
      invalidate: async () => {},
      trustedReplayRuntime: f.ports.trustedRuntime,
    });
    services.push(service);
    const snapshot = async () =>
      (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
    const execute = async (
      operation: Extract<GitToolsOperation, { kind: "stage" | "continue" | "abort" }>,
    ) => {
      const current = await snapshot();
      return service.execute("w", operation, current.head, current.stateToken);
    };
    const state = (await service.read("w", { kind: "replayInspect" })) as GitReplayState;
    expect(state.managed).toBe(false);
    expect(state.phase).toBe("unmanaged");
    if (action === "continue") {
      await writeFile(path.join(f.cwd, "one.txt"), "ordinary resolved\n");
      await execute({ kind: "stage", paths: ["one.txt"] });
      const result = await execute({ kind: "continue", operation: "rebase" });
      expect(result.snapshot.inProgress).toBeNull();
      expect(await readFile(path.join(f.cwd, "one.txt"), "utf8")).toBe("ordinary resolved\n");
    } else {
      const result = await execute({ kind: "abort", operation: "rebase", confirm: true });
      expect(result.snapshot.inProgress).toBeNull();
      expect(result.snapshot.head).toBe(original);
    }
  }
}, 180000);
