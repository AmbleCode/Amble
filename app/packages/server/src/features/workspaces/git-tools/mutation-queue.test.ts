import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import pino from "pino";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { CheckoutSession } from "../../../server/session/checkout/checkout-session.js";
import { createNoopWorkspaceGitService } from "../../../server/test-utils/workspace-git-service-stub.js";
import { GitToolsService, runGitRepositoryMutation } from "./index.js";
import type { GitToolsSnapshot } from "@getpaseo/protocol/git-tools";
const roots: string[] = [],
  services: GitToolsService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.dispose()));
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});
async function fixture() {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "amble-git-queue-"));
  roots.push(cwd);
  const git = async (...args: string[]) =>
    (await runGitCommand(args, { cwd, timeout: 10000 })).stdout;
  await git("init", "--initial-branch=main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  await git("config", "tag.gpgsign", "false");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "original a\n");
  await writeFile(path.join(cwd, "b.txt"), "original b\n");
  await git("add", ".");
  await git("commit", "-m", "initial");
  return { cwd, git };
}
test("native manual commit and legacy stage-all commit share the same repository lease", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "changed a\n");
  await writeFile(path.join(f.cwd, "b.txt"), "changed b\n");
  await f.git("add", "a.txt");
  let release!: () => void, began!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    began = resolve;
  });
  const service = new GitToolsService({
    authorize: async () => true,
    resolveWorkspace: async () => ({ cwd: f.cwd, repositoryRoot: f.cwd }),
    invalidate: async () => {},
    runGit: async (args, options) => {
      if (args.includes("commit")) {
        began();
        await gate;
      }
      return runGitCommand(args, options);
    },
  });
  services.push(service);
  let legacyEntered = false,
    legacyQueued = false;
  const emit = vi.fn();
  const checkout = new CheckoutSession({
    host: {
      emit,
      emitWorkspaceUpdateForCwd: async () => {},
      handleWorkspaceGitBranchSnapshot: () => {},
      renameCurrentBranch: vi.fn(),
      withGitMutation: async (cwd, action) => {
        legacyQueued = true;
        return runGitRepositoryMutation(cwd, async () => {
          legacyEntered = true;
          return action();
        });
      },
    },
    gitMutation: { checkoutExistingBranch: vi.fn(), notifyGitMutation: async () => {} },
    workspaceGitService: createNoopWorkspaceGitService(),
    github: {} as never,
    checkoutDiffManager: { read: vi.fn(), subscribe: vi.fn(), scheduleRefreshForCwd: vi.fn() },
    gitMetadataGenerator: { generateCommitMessage: vi.fn() } as never,
    paseoHome: f.cwd,
    worktreesRoot: undefined,
    logger: pino({ level: "silent" }),
  });
  const before = (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const manual = service.execute(
    "w",
    { kind: "commit", summary: "Manual" },
    before.head,
    before.stateToken,
  );
  await started;
  const legacy = checkout.handleCheckoutCommitRequest({
    type: "checkout_commit_request",
    cwd: f.cwd,
    message: "Legacy",
    addAll: true,
    requestId: "legacy",
  });
  try {
    await vi.waitFor(() => expect(legacyQueued).toBe(true));
    expect(legacyEntered).toBe(false);
    expect(await f.git("diff", "--cached", "--name-only")).toBe("a.txt\n");
  } finally {
    release();
  }
  const result = await manual;
  await legacy;
  expect(await f.git("show", `${result.snapshot.head}:b.txt`)).toBe("original b\n");
  expect(await f.git("show", "HEAD:b.txt")).toBe("changed b\n");
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "checkout_commit_response",
      payload: expect.objectContaining({ success: true }),
    }),
  );
  checkout.cleanup();
});
test("nested existing primitives reuse an active lease without deadlock", async () => {
  const f = await fixture();
  await runGitRepositoryMutation(f.cwd, () =>
    runGitRepositoryMutation(f.cwd, async () => {
      await f.git("branch", "nested");
    }),
  );
  expect(await f.git("branch", "--list", "nested")).toContain("nested");
});
test("same common-dir lease serializes linked worktree actions", async () => {
  const f = await fixture();
  const linked = path.join(f.cwd, "linked");
  await f.git("worktree", "add", "-b", "linked", linked);
  let release!: () => void, began!: () => void;
  const gate = new Promise<void>((resolve) => {
      release = resolve;
    }),
    started = new Promise<void>((resolve) => {
      began = resolve;
    });
  const order: string[] = [];
  const first = runGitRepositoryMutation(f.cwd, async () => {
    order.push("first");
    began();
    await gate;
    order.push("released");
  });
  await started;
  const second = runGitRepositoryMutation(linked, async () => {
    order.push("second");
  });
  release();
  await Promise.all([first, second]);
  expect(order).toEqual(["first", "released", "second"]);
});
