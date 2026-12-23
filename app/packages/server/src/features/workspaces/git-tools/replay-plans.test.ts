import { afterEach, expect, test } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { runGitCommand } from "../../../utils/run-git-command.js";
import {
  ReplayPlans,
  validateReplaySteps,
  type ReplayEligibleCommit,
  type ReplayPlanPorts,
} from "./replay-plans.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const eligible: ReplayEligibleCommit[] = ["a", "b", "c"].map((value, index) => ({
  commitId: value.repeat(64),
  oid: value.repeat(40),
  parents: [index ? ["a", "b"][index - 1]!.repeat(40) : "f".repeat(40)],
  summary: value,
}));
test("pure replay validation maps host IDs, complete reordered coverage and explicit drops", () => {
  const result = validateReplaySteps(eligible, [
    {
      kind: "reword",
      commitId: eligible[2]!.commitId,
      summary: "Editable summary",
      body: "Body\nkept",
    },
    { kind: "drop", commitId: eligible[1]!.commitId },
    { kind: "pick", commitId: eligible[0]!.commitId },
  ]);
  expect(result.map((step) => step.oid)).toEqual([
    eligible[2]!.oid,
    eligible[1]!.oid,
    eligible[0]!.oid,
  ]);
  expect(result[0]).toMatchObject({
    kind: "reword",
    summary: "Editable summary",
    body: "Body\nkept",
  });
});
test("pure replay validation denies missing, duplicate, foreign and injected steps", () => {
  const picks = eligible.map((commit) => ({ kind: "pick", commitId: commit.commitId }));
  expect(() => validateReplaySteps(eligible, picks.slice(1))).toThrow("COVERAGE");
  expect(() => validateReplaySteps(eligible, [picks[0], picks[0], picks[2]])).toThrow("COVERAGE");
  expect(() =>
    validateReplaySteps(eligible, [{ kind: "pick", commitId: "f".repeat(64) }, picks[1], picks[2]]),
  ).toThrow("COVERAGE");
  expect(() =>
    validateReplaySteps(eligible, [{ ...picks[0], oid: "f".repeat(40) }, picks[1], picks[2]]),
  ).toThrow("STEP");
  expect(() =>
    validateReplaySteps(eligible, [
      { kind: "exec", commitId: eligible[0]!.commitId, script: "evil" },
      picks[1],
      picks[2],
    ]),
  ).toThrow("STEP");
});
test("pure replay fold rules require surviving target and prohibit edit-boundary folds", () => {
  const [a, b, c] = eligible;
  expect(() =>
    validateReplaySteps(eligible, [
      { kind: "fixup", commitId: a!.commitId },
      { kind: "pick", commitId: b!.commitId },
      { kind: "pick", commitId: c!.commitId },
    ]),
  ).toThrow("FOLD");
  expect(() =>
    validateReplaySteps(eligible, [
      { kind: "drop", commitId: a!.commitId },
      { kind: "squash", commitId: b!.commitId, summary: "fold" },
      { kind: "pick", commitId: c!.commitId },
    ]),
  ).toThrow("FOLD");
  expect(() =>
    validateReplaySteps(eligible, [
      { kind: "pick", commitId: a!.commitId },
      { kind: "edit", commitId: b!.commitId },
      { kind: "fixup", commitId: c!.commitId },
    ]),
  ).toThrow("FOLD");
  expect(
    validateReplaySteps(eligible, [
      { kind: "pick", commitId: a!.commitId },
      { kind: "squash", commitId: b!.commitId, summary: "fold" },
      { kind: "fixup", commitId: c!.commitId },
    ]),
  ).toHaveLength(3);
});
test("pure replay message bounds and merge eligibility cannot be bypassed", () => {
  const tail = eligible.slice(1).map((commit) => ({ kind: "pick", commitId: commit.commitId }));
  for (const message of [
    { summary: "" },
    { summary: "bad\nsummary" },
    { summary: "x".repeat(501) },
    { summary: "ok", body: "x".repeat(20001) },
    { summary: "ok", body: "bad\0body" },
  ])
    expect(() =>
      validateReplaySteps(eligible, [
        { kind: "reword", commitId: eligible[0]!.commitId, ...message },
        ...tail,
      ]),
    ).toThrow("MESSAGE");
  expect(() =>
    validateReplaySteps(
      [{ ...eligible[0]!, parents: ["d".repeat(40), "e".repeat(40)] }],
      [{ kind: "pick", commitId: eligible[0]!.commitId }],
    ),
  ).toThrow("MERGE_PLAN_UNSUPPORTED");
});

const fixtures: { cwd: string; plans: ReplayPlans }[] = [];
afterEach(async () => {
  for (const f of fixtures.splice(0)) {
    f.plans.dispose();
    await removeTempDir(f.cwd);
  }
});
async function fixture() {
  const cwd = await createTempDir("amble-replay-preview-", { cleanup: "manual" });
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "-b", "main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await git("config", "core.autocrlf", "false");
  const commit = async (message: string) => {
    await git("add", "--all");
    await git("commit", "-m", message);
    return (await git("rev-parse", "HEAD")).trim();
  };
  await writeFile(path.join(cwd, "a.txt"), "base\n");
  const base = await commit("base");
  await git("branch", "base", base);
  for (const value of ["one", "two", "three"]) {
    await writeFile(path.join(cwd, "a.txt"), value + "\n");
    await commit(value);
  }
  const context = { workspaceId: "w", cwd, sourceGeneration: "g1" };
  let allowed = true;
  let now = 1000;
  let changed = false;
  let commands = 0;
  const ports: ReplayPlanPorts = {
    authorize: async (c) =>
      allowed && c.workspaceId === "w" && c.cwd === cwd && c.sourceGeneration === "g1",
    authorizePath: async () => true,
    withRepositoryRead: async (_c, read) => read(),
    git: async (c, args, maxOutputBytes) => {
      commands++;
      return (await runGitCommand(args, { cwd: c.cwd, maxOutputBytes })).stdout;
    },
    snapshot: async () => {
      const head = (await git("rev-parse", "HEAD")).trim();
      const branch = (await git("symbolic-ref", "--short", "HEAD")).trim();
      const status = await git("status", "--porcelain=v1");
      return {
        head,
        branch,
        stateToken: createHash("sha256")
          .update(head + "\0" + status + (changed ? "changed" : ""))
          .digest("hex"),
        commonIdentity: "registered-main-fixture",
        dirty: !!status,
        inProgress: false,
        checkedOutElsewhere: false,
      };
    },
    sanitizeMetadata: (text) => text.replace(/https?:\/\/\S+/g, "[remote]"),
    now: () => now,
  };
  const plans = new ReplayPlans(ports);
  fixtures.push({ cwd, plans });
  return {
    cwd,
    git,
    commit,
    base,
    context,
    ports,
    plans,
    commands: () => commands,
    deny: () => {
      allowed = false;
    },
    change: () => {
      changed = true;
    },
    expire: () => {
      now += 300001;
    },
  };
}
test("actual readonly replay preview pins eligible commit range and validates reorder without repository changes", async () => {
  const f = await fixture();
  const before = await f.git("rev-parse", "HEAD");
  const preview = await f.plans.preview(f.context, { upstream: "base" });
  expect(preview.commits.map((commit) => commit.summary)).toEqual(["one", "two", "three"]);
  expect(preview.upstreamOid).toBe(f.base);
  expect(preview.startBlockedBy).toEqual([]);
  const steps = preview.commits
    .toReversed()
    .map((commit) => ({ kind: "pick", commitId: commit.commitId }));
  const plan = await f.plans.validate(f.context, {
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps,
  });
  expect(plan.steps.map((step) => step.oid)).toEqual(
    preview.commits.toReversed().map((commit) => commit.oid),
  );
  expect(plan.survivingCount).toBe(3);
  expect(await f.git("rev-parse", "HEAD")).toBe(before);
  expect(await f.git("status", "--porcelain=v1")).toBe("");
});

test("parallel immutable ref validation drains its admitted sibling before rejecting", async () => {
  const f = await fixture();
  await f.git("branch", "onto", "base");
  const preview = await f.plans.preview(f.context, { upstream: "base", onto: "onto" });
  const original = f.ports.git;
  let entered!: () => void;
  let release!: () => void;
  const siblingEntered = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const siblingReleased = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.ports.git = async (context, args, maxBytes) => {
    if (args.includes("base^{commit}")) throw new Error("TEST_REF_FAILURE");
    if (args.includes("onto^{commit}")) {
      entered();
      await siblingReleased;
    }
    return original(context, args, maxBytes);
  };
  let settled = false;
  const validation = f.plans.validate(f.context, {
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps: preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
  });
  void validation.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
      return undefined;
    },
  );
  await siblingEntered;
  expect(settled).toBe(false);
  release();
  await expect(validation).rejects.toThrow("TEST_REF_FAILURE");
  expect(settled).toBe(true);
});
test("actual replay private IDs, source state, expiry and authority stay pinned", async () => {
  const f = await fixture();
  const preview = await f.plans.preview(f.context, { upstream: "base" });
  const steps = preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId }));
  const other = new ReplayPlans(f.ports);
  try {
    await expect(
      other.validate(f.context, {
        previewId: preview.previewId,
        previewToken: preview.previewToken,
        steps,
      }),
    ).rejects.toThrow("STALE_PREVIEW");
  } finally {
    other.dispose();
  }
  await expect(
    f.plans.validate(f.context, {
      previewId: preview.previewId,
      previewToken: "f".repeat(64),
      steps,
    }),
  ).rejects.toThrow("STALE_PREVIEW");
  await expect(
    f.plans.validate(
      { ...f.context, workspaceId: "other" },
      { previewId: preview.previewId, previewToken: preview.previewToken, steps },
    ),
  ).rejects.toThrow("DENIED");
  await expect(
    f.plans.validate(
      { ...f.context, sourceGeneration: "retired" },
      { previewId: preview.previewId, previewToken: preview.previewToken, steps },
    ),
  ).rejects.toThrow("DENIED");
  // Returned DTO is not the authority cache.
  preview.commits[0]!.oid = "f".repeat(40);
  const plan = await f.plans.validate(f.context, {
    previewId: preview.previewId,
    previewToken: preview.previewToken,
    steps,
  });
  expect(plan.steps[0]!.oid).not.toBe("f".repeat(40));
  f.change();
  await expect(
    f.plans.validate(f.context, {
      previewId: preview.previewId,
      previewToken: preview.previewToken,
      steps,
    }),
  ).rejects.toThrow("STALE_PREVIEW");
  const refreshed = await f.plans.preview(f.context, { upstream: "base" });
  f.expire();
  await expect(
    f.plans.validate(f.context, {
      previewId: refreshed.previewId,
      previewToken: refreshed.previewToken,
      steps: refreshed.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
    }),
  ).rejects.toThrow("STALE_PREVIEW");
  f.deny();
  const count = f.commands();
  await expect(f.plans.preview(f.context, { upstream: "base" })).rejects.toThrow("DENIED");
  expect(f.commands()).toBe(count);
});
test("actual replay rejects truncated eligibility and real merge graphs rather than flattening", async () => {
  const f = await fixture();
  await expect(f.plans.preview(f.context, { upstream: "base", limit: 2 })).rejects.toThrow(
    "PLAN_LIMIT",
  );
  await f.git("checkout", "-b", "side");
  await writeFile(path.join(f.cwd, "side.txt"), "side\n");
  await f.commit("side");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "main.txt"), "main\n");
  await f.commit("main");
  await f.git("merge", "--no-edit", "side");
  await expect(f.plans.preview(f.context, { upstream: "base" })).rejects.toThrow(
    "MERGE_PLAN_UNSUPPORTED",
  );
});
test("actual replay detects changing onto refs and revocation during preview IO", async () => {
  const f = await fixture();
  await f.git("branch", "onto", f.base);
  const preview = await f.plans.preview(f.context, { upstream: "base", onto: "onto" });
  await f.git("branch", "--force", "onto", "HEAD");
  await expect(
    f.plans.validate(f.context, {
      previewId: preview.previewId,
      previewToken: preview.previewToken,
      steps: preview.commits.map((commit) => ({ kind: "pick", commitId: commit.commitId })),
    }),
  ).rejects.toThrow("STALE_PREVIEW");
  const original = f.ports.git;
  f.ports.git = async (...args) => {
    const result = await original(...args);
    if (args[1].includes("show")) f.deny();
    return result;
  };
  await expect(f.plans.preview(f.context, { upstream: "base" })).rejects.toThrow("DENIED");
});
