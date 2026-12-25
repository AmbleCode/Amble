import { afterEach, expect, test, vi } from "vitest";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import pino from "pino";
import { Session } from "../../../server/session.js";
import {
  SessionAuthorization,
  type DaemonPermission,
} from "../../../server/authorization/index.js";
import { CheckoutSession } from "../../../server/session/checkout/checkout-session.js";
import { createNoopWorkspaceGitService } from "../../../server/test-utils/workspace-git-service-stub.js";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { runGitRepositoryMutation } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const cwd = await createTempDir("amble-legacy-lease-", { cleanup: "manual" });
  roots.push(cwd);
  const git = async (...args: string[]) =>
    (await runGitCommand(args, { cwd, timeout: 10000 })).stdout;
  await git("init", "--initial-branch=main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "commit.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "a");
  await git("add", ".");
  await git("commit", "-m", "initial");
  return { cwd, git };
}
interface LegacyHarness {
  withAuthorizedGitMutation<T>(
    cwd: string,
    action: () => Promise<T>,
    creation?: boolean,
  ): Promise<T>;
}
function sessionHarness(permissions: DaemonPermission[]) {
  const session = Object.create(Session.prototype) as Session;
  const authorization = new SessionAuthorization(permissions);
  Object.assign(session, {
    authorization,
    gitToolsGeneration: 0,
    isCleanedUp: false,
    developerPolicy: undefined,
    isRemote: true,
    principalId: "hub",
    revalidatePrincipal: () => undefined,
  });
  return { internal: session as unknown as LegacyHarness, authorization };
}
test.each(["hub.execute", "workspace.manage"] as const)(
  "existing internal/Hub creation permission %s works without an Owner revalidator",
  async (permission) => {
    const f = await fixture();
    const { internal } = sessionHarness([permission]);
    await internal.withAuthorizedGitMutation(f.cwd, () => f.git("branch", "created"), true);
    expect(await f.git("branch", "--list", "created")).toContain("created");
  },
);
test("queued existing creation rechecks revoked permissions before any branch write", async () => {
  const f = await fixture();
  const { internal, authorization } = sessionHarness(["hub.execute"]);
  let release!: () => void, began!: () => void;
  const gate = new Promise<void>((resolve) => {
      release = resolve;
    }),
    started = new Promise<void>((resolve) => {
      began = resolve;
    });
  const lease = runGitRepositoryMutation(f.cwd, async () => {
    began();
    await gate;
  });
  await started;
  const action = vi.fn(() => f.git("branch", "forbidden"));
  const result = internal
    .withAuthorizedGitMutation(f.cwd, action, true)
    .catch((error: unknown) => error);
  authorization.replacePermissions([]);
  release();
  await lease;
  expect(await result).toMatchObject({ message: "GIT_TOOLS_DENIED" });
  expect(action).not.toHaveBeenCalled();
  expect(await f.git("branch", "--list", "forbidden")).toBe("");
});
test("user branch switching remains workspace.write guarded even when creation rights exist", async () => {
  const f = await fixture();
  const { internal } = sessionHarness(["hub.execute", "workspace.manage"]);
  const checkoutExistingBranch = vi.fn();
  const emit = vi.fn();
  const checkout = new CheckoutSession({
    host: {
      emit,
      emitWorkspaceUpdateForCwd: async () => {},
      handleWorkspaceGitBranchSnapshot: () => {},
      renameCurrentBranch: vi.fn(),
      withGitMutation: (cwd, action) => internal.withAuthorizedGitMutation(cwd, action),
    },
    gitMutation: { checkoutExistingBranch, notifyGitMutation: async () => {} },
    workspaceGitService: createNoopWorkspaceGitService(),
    github: {} as never,
    checkoutDiffManager: { read: vi.fn(), subscribe: vi.fn(), scheduleRefreshForCwd: vi.fn() },
    gitMetadataGenerator: {} as never,
    paseoHome: f.cwd,
    worktreesRoot: undefined,
    logger: pino({ level: "silent" }),
  });
  await checkout.handleCheckoutSwitchBranchRequest({
    type: "checkout_switch_branch_request",
    cwd: f.cwd,
    branch: "main",
    requestId: "switch",
  });
  expect(checkoutExistingBranch).not.toHaveBeenCalled();
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      type: "checkout_switch_branch_response",
      payload: expect.objectContaining({ success: false }),
    }),
  );
  checkout.cleanup();
});
