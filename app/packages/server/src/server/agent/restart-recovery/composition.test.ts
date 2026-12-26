import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import type { StoredAgentRecord } from "../agent-storage.js";
import type { AgentInitializationAdmission, AgentInitializationContext } from "../agent-manager.js";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import type { ProjectRegistry, WorkspaceRegistry } from "../../workspace-registry.js";
import {
  AgentRestartRecovery,
  createRestartRecoveryAuthorization,
  createRestartRecoveryContinuation,
  type RestartRecoveryAuthority,
  type RestartRecoveryContinuationManager,
  type RestartRecoveryContinuationOptions,
  type RestartRecoveryExecution,
  type RestartRecoveryGuard,
  RESTART_RECOVERY_PROMPT,
} from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function fixture(historyPromotion = false) {
  const root = await createTempDir("amble-restart-composition-", { cleanup: "manual" });
  const a = path.join(root, "a");
  const b = path.join(root, "b");
  await Promise.all([mkdir(a), mkdir(b)]);
  const record: StoredAgentRecord = {
    id: "agent",
    provider: "codex",
    cwd: a,
    workspaceId: "workspace",
    createdAt: "2026-10-09T00:00:00Z",
    updatedAt: "2026-10-09T00:00:00Z",
    labels: {},
    lastStatus: "closed",
    persistence: { provider: "codex", sessionId: "native" },
    restartRecovery: { turnId: "interrupted" },
    owner: { kind: "device", principalId: "developer" },
    config: { model: "saved-model" },
  };
  let workspace = {
    workspaceId: "workspace",
    projectId: "project-a",
    cwd: a,
    archivedAt: null as string | null,
  };
  const projects = new Map([
    ["project-a", { projectId: "project-a", rootPath: a, archivedAt: null as string | null }],
    ["project-b", { projectId: "project-b", rootPath: a, archivedAt: null as string | null }],
  ]);
  let authorized = true;
  let live: RestartRecoveryExecution | null = historyPromotion
    ? { workspaceId: "workspace", cwd: a, config: { cwd: a } }
    : null;
  let storageHold = false;
  let finalHold = false;
  let initializationHold = false;
  let initializationStorageHold = false;
  let restoring = false;
  let running = false;
  let afterInitializationReview: (() => void) | undefined;
  let afterInitialization: (() => void) | undefined;
  const storageReached = deferred();
  const storageRelease = deferred();
  const finalReached = deferred();
  const finalRelease = deferred();
  const initializationReached = deferred();
  const initializationRelease = deferred();
  const initializationStorageReached = deferred();
  const initializationStorageRelease = deferred();
  const initialized = vi.fn();
  const started = vi.fn();
  const failed = vi.fn(async () => {});
  const authority: RestartRecoveryAuthority = {
    workspaces: { get: async () => workspace } as unknown as Pick<WorkspaceRegistry, "get">,
    projects: { get: async (id: string) => projects.get(id) ?? null } as unknown as Pick<
      ProjectRegistry,
      "get"
    >,
    principal: () => {
      if (!authorized) throw new Error("OWNER_CREDENTIAL_DENIED");
      // Both grants and all physical paths remain valid in registry-only denials.
      return {
        permissions: ["workspace.write"],
        developer: { projectIds: ["project-a", "project-b"] },
      };
    },
    allowsModel: () => true,
    isRemoteProvider: () => false,
  };
  const manager: RestartRecoveryContinuationManager = {
    streamAgent: vi.fn(
      (_id: string, _prompt: string, options: RestartRecoveryContinuationOptions) =>
        (async function* () {
          if (finalHold) {
            finalReached.resolve();
            await finalRelease.promise;
          }
          // Faithful receiving contract: the gate is optional for legacy callers.
          // Omitting the adapter's hook must reproduce a native start, not a fake error.
          if (options.assertAdmissionCurrent) await options.assertAdmissionCurrent();
          options.assertCanRun();
          started(options);
          yield { type: "turn_started" as const, provider: "codex", turnId: "turn" };
          yield { type: "turn_completed" as const, provider: "codex", turnId: "turn" };
        })(),
    ),
  };
  const auth = createRestartRecoveryAuthorization({ authority, getAgent: () => live });
  let authorizations = 0;
  let originalGuard: RestartRecoveryGuard | undefined;
  let secondAuthorization: (() => void) | undefined;
  const nativeContext: AgentInitializationContext = {
    agentId: record.id,
    workspaceId: record.workspaceId,
    owner: record.owner,
    labels: record.labels,
    config: { provider: "codex", cwd: a, model: "saved-model" },
    launchConfig: { provider: "codex", cwd: a, model: "saved-model" },
  };
  const restore = vi.fn(async (_id: string, admission: AgentInitializationAdmission) => {
    restoring = true;
    try {
      // Reproduce the native history-promotion interval: authorization observed
      // the inert target, then its loader deliberately removed that live entry.
      if (historyPromotion) live = null;
      if (initializationHold) {
        initializationReached.resolve();
        await initializationRelease.promise;
      }
      // These are real recovery callbacks on a mock native boundary. Actual
      // manager/client held-boundary controls remain with the receiving owner.
      await admission.recheck?.(nativeContext);
      afterInitializationReview?.();
      admission.assertCurrent(nativeContext);
      initialized(nativeContext);
      live ??= {
        workspaceId: nativeContext.workspaceId,
        cwd: nativeContext.launchConfig.cwd,
        config: nativeContext.config,
      };
      afterInitialization?.();
    } finally {
      restoring = false;
    }
  });
  const recovery = new AgentRestartRecovery({
    enabled: () => true,
    claim: async () => {
      record.restartRecovery = { ...record.restartRecovery, resumed: true };
      return record;
    },
    abandon: async () => {},
    list: async () => [record],
    get: async () => {
      if (restoring && initializationStorageHold) {
        initializationStorageReached.resolve();
        await initializationStorageRelease.promise;
      }
      return record;
    },
    isRunning: () => running,
    prompt: () => RESTART_RECOVERY_PROMPT,
    restore,
    authorize: async (saved) => {
      authorizations++;
      if (authorizations === 2) secondAuthorization?.();
      const guard = await auth(saved);
      originalGuard ??= guard;
      return guard;
    },
    continue: createRestartRecoveryContinuation({
      manager,
      getRecord: async () => {
        if (storageHold) {
          storageReached.resolve();
          await storageRelease.promise;
        }
        return record;
      },
      warn: () => {},
    }),
    failed,
    warn: () => {},
  });
  let flow: Promise<void> | undefined;
  onTestFinished(async () => {
    recovery.stop();
    storageRelease.resolve();
    finalRelease.resolve();
    initializationRelease.resolve();
    initializationStorageRelease.resolve();
    await flow;
    const absolute = path.resolve(root);
    if (
      absolute !== root ||
      !absolute.startsWith(path.resolve(tmpdir()) + path.sep) ||
      !path.basename(absolute).startsWith("amble-restart-composition-")
    )
      throw new Error("Fixture cleanup boundary changed");
    await removeTempDir(absolute);
  });
  return {
    record,
    manager,
    recovery,
    started,
    failed,
    restore,
    initialized,
    nativeContext,
    a,
    b,
    getLive: () => live,
    setLive: (value: RestartRecoveryExecution | null) => {
      live = value;
    },
    start: () => (flow = recovery.start()),
    holdStorage: () => {
      storageHold = true;
      return storageReached.promise;
    },
    releaseStorage: storageRelease.resolve,
    holdFinal: () => {
      finalHold = true;
      return finalReached.promise;
    },
    releaseFinal: finalRelease.resolve,
    holdInitialization: () => {
      initializationHold = true;
      return initializationReached.promise;
    },
    releaseInitialization: initializationRelease.resolve,
    holdInitializationStorage: () => {
      initializationStorageHold = true;
      return initializationStorageReached.promise;
    },
    releaseInitializationStorage: initializationStorageRelease.resolve,
    afterInitializationReview: (action: () => void) => {
      afterInitializationReview = action;
    },
    afterInitialization: (action: () => void) => {
      afterInitialization = action;
    },
    originalGuard: () => {
      if (!originalGuard) throw new Error("Original authorization has not been captured");
      return originalGuard;
    },
    markRunning: () => {
      running = true;
    },
    onSecondAuthorization: (action: () => void) => {
      secondAuthorization = action;
    },
    authorizations: () => authorizations,
    revoke: () => {
      authorized = false;
    },
    mutateRegistry: (kind: string) => {
      if (kind === "retarget") workspace = { ...workspace, projectId: "project-b" };
      if (kind === "workspace-archive") workspace = { ...workspace, archivedAt: "archived" };
      if (kind === "project-archive")
        projects.set("project-a", { projectId: "project-a", rootPath: a, archivedAt: "archived" });
    },
    moveExecution: () => {
      workspace = { ...workspace, projectId: "project-b", cwd: b };
      projects.set("project-b", { projectId: "project-b", rootPath: b, archivedAt: null });
      record.cwd = b;
      live = { workspaceId: "workspace", cwd: b, config: { cwd: b } };
    },
  };
}

test("unchanged actual composition starts once with both manager admission fences", async () => {
  const f = await fixture();
  await f.start();
  expect(f.started).toHaveBeenCalledOnce();
  expect(f.initialized).toHaveBeenCalledOnce();
  expect(f.failed).not.toHaveBeenCalled();
  expect(f.started.mock.calls[0]?.[0]).toMatchObject({
    assertCanRun: expect.any(Function),
    assertAdmissionCurrent: expect.any(Function),
    isRestartRecovery: true,
  });
});

test.each(["workspace", "cwd", "config"])(
  "a mismatching restored live %s starts no turn",
  async (mismatch) => {
    const f = await fixture();
    f.restore.mockImplementation(async () => {
      const live = { workspaceId: "workspace", cwd: f.a, config: { cwd: f.a } };
      if (mismatch === "workspace") live.workspaceId = "other";
      if (mismatch === "cwd") live.cwd = f.b;
      if (mismatch === "config") live.config.cwd = f.b;
      f.setLive(live);
    });
    await f.start();
    expect(f.started).not.toHaveBeenCalled();
  },
);

test("a same-ID mismatching cached live execution is not reused as an authorized turn", async () => {
  const f = await fixture();
  f.setLive({ workspaceId: "workspace", cwd: f.b, config: { cwd: f.b } });
  await f.start();
  expect(f.restore).not.toHaveBeenCalled();
  expect(f.started).not.toHaveBeenCalled();
});

test.each(["retarget", "workspace-archive", "project-archive"])(
  "%s during the continuation storage await starts no turn with old grants/paths retained",
  async (mutation) => {
    const f = await fixture();
    const reached = f.holdStorage();
    const work = f.start();
    await reached;
    expect(f.authorizations()).toBe(2);
    f.mutateRegistry(mutation);
    f.releaseStorage();
    await work;
    expect(f.started).not.toHaveBeenCalled();
  },
);

test.each(["retarget", "workspace-archive", "project-archive"])(
  "%s at final native admission starts no turn with old grants/paths retained",
  async (mutation) => {
    const f = await fixture();
    const reached = f.holdFinal();
    const work = f.start();
    await reached;
    f.mutateRegistry(mutation);
    f.releaseFinal();
    await work;
    expect(f.started).not.toHaveBeenCalled();
  },
);

test("fresh second authorization never replaces the original captured placement pin", async () => {
  const f = await fixture();
  f.onSecondAuthorization(f.moveExecution);
  await f.start();
  expect(f.started).not.toHaveBeenCalled();
});

test.each(["stop", "revoke", "intent"])(
  "late %s retains its existing zero-turn guard",
  async (action) => {
    const f = await fixture();
    const reached = f.holdFinal();
    const work = f.start();
    await reached;
    if (action === "stop") f.recovery.stop();
    if (action === "revoke") f.revoke();
    if (action === "intent") f.record.restartRecovery = { turnId: "newer-user-task" };
    f.releaseFinal();
    await work;
    expect(f.started).not.toHaveBeenCalled();
    if (action === "intent") expect(f.failed).not.toHaveBeenCalled();
  },
);

test.each([
  "retarget",
  "workspace-archive",
  "project-archive",
  "stop",
  "revoke",
  "intent",
  "active-run",
])(
  "%s during native configuration waits denies initialization before any continuation",
  async (mutation) => {
    const f = await fixture();
    const reached = f.holdInitialization();
    const work = f.start();
    await reached;
    expect(f.authorizations()).toBe(1);
    if (mutation === "stop") f.recovery.stop();
    else if (mutation === "revoke") f.revoke();
    else if (mutation === "intent") f.record.restartRecovery = { turnId: "newer-task" };
    else if (mutation === "active-run") f.markRunning();
    else f.mutateRegistry(mutation);
    f.releaseInitialization();
    await work;
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
    if (mutation === "intent") expect(f.failed).not.toHaveBeenCalled();
  },
);

test.each(["retarget", "project-archive", "revoke", "intent"])(
  "%s during initialization's durable read retains original intent and placement",
  async (mutation) => {
    const f = await fixture();
    const reached = f.holdInitializationStorage();
    const work = f.start();
    await reached;
    if (mutation === "revoke") f.revoke();
    else if (mutation === "intent") f.record.restartRecovery = { turnId: "newer-task" };
    else f.mutateRegistry(mutation);
    f.releaseInitializationStorage();
    await work;
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
    if (mutation === "intent") expect(f.failed).not.toHaveBeenCalled();
  },
);

test.each(["config", "launchConfig"] as const)(
  "final %s provider must match the saved provider",
  async (target) => {
    const f = await fixture();
    f.nativeContext[target].provider = "claude";
    await f.start();
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
  },
);

test.each([
  ["config", "model"],
  ["config", "cwd"],
  ["config", "remoteInference"],
  ["launchConfig", "model"],
  ["launchConfig", "cwd"],
  ["launchConfig", "remoteInference"],
] as const)(
  "final %s.%s must match saved execution before native initialization",
  async (target, field) => {
    const f = await fixture();
    if (field === "model") f.nativeContext[target].model = "replacement-model";
    if (field === "cwd") f.nativeContext[target].cwd = f.b;
    if (field === "remoteInference") f.nativeContext[target].remoteInference = true;
    await f.start();
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
  },
);

test.each(["id", "workspace", "owner", "parent", "cross-host", "saved-model", "saved-owner"])(
  "changed %s references cannot reuse original initialization admission",
  async (reference) => {
    const f = await fixture();
    const reached = f.holdInitialization();
    const work = f.start();
    await reached;
    if (reference === "id") f.nativeContext.agentId = "replacement";
    if (reference === "workspace") f.nativeContext.workspaceId = "replacement";
    if (reference === "owner")
      f.nativeContext.owner = { kind: "device", principalId: "replacement" };
    if (reference === "parent") f.nativeContext.labels = { [PARENT_AGENT_ID_LABEL]: "replacement" };
    if (reference === "cross-host") f.nativeContext.crossHostLocalWorker = true;
    if (reference === "saved-model") f.record.config = { model: "replacement-model" };
    if (reference === "saved-owner")
      f.record.owner = { kind: "device", principalId: "replacement" };
    f.releaseInitialization();
    await work;
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
  },
);

test.each(["stop", "revoke", "cwd", "model", "intent"])(
  "synchronous final initialization denies %s after the asynchronous review",
  async (change) => {
    const f = await fixture();
    f.afterInitializationReview(() => {
      if (change === "stop") f.recovery.stop();
      if (change === "revoke") f.revoke();
      if (change === "cwd") f.nativeContext.launchConfig.cwd = f.b;
      if (change === "model") f.nativeContext.launchConfig.model = "replacement-model";
      if (change === "intent") f.record.restartRecovery = { turnId: "newer-task" };
    });
    await f.start();
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
    if (change === "intent") expect(f.failed).not.toHaveBeenCalled();
  },
);

test("saved unspecified model cannot be repinned to the current resolved default", async () => {
  const f = await fixture();
  f.record.config = undefined;
  await f.start();
  expect(f.initialized).not.toHaveBeenCalled();
  expect(f.started).not.toHaveBeenCalled();
});

test("original strong guard admits unchanged inert-live to absent-target native promotion", async () => {
  const f = await fixture(true);
  const reached = f.holdInitialization();
  const work = f.start();
  await reached;
  const original = f.originalGuard();
  const pin = original.placement;
  expect(f.getLive()).toBeNull();
  // Ordinary live disappearance still denies during this interval. Only the
  // prospective candidate port can admit native restoration of this target.
  expect(() => original()).toThrow("DEVELOPER_ACCESS_DENIED");
  f.releaseInitialization();
  await work;
  expect(f.initialized).toHaveBeenCalledOnce();
  expect(f.started).toHaveBeenCalledOnce();
  expect(f.failed).not.toHaveBeenCalled();
  expect(original.placement).toBe(pin);
  expect(() => original()).not.toThrow();
});

test.each(["after-restore", "before-prompt"])(
  "a promoted target disappearing %s retains ordinary strong live denial",
  async (boundary) => {
    const f = await fixture(true);
    if (boundary === "after-restore") {
      f.afterInitialization(() => f.setLive(null));
      await f.start();
    } else {
      const reached = f.holdFinal();
      const work = f.start();
      await reached;
      f.setLive(null);
      f.releaseFinal();
      await work;
    }
    expect(f.initialized).toHaveBeenCalledOnce();
    expect(f.started).not.toHaveBeenCalled();
    expect(() => f.originalGuard()()).toThrow("DEVELOPER_ACCESS_DENIED");
  },
);

test.each(["stop", "revoke", "retarget", "intent"])(
  "strong-guard history promotion retains %s denial while target is deliberately absent",
  async (change) => {
    const f = await fixture(true);
    const reached = f.holdInitialization();
    const work = f.start();
    await reached;
    expect(f.getLive()).toBeNull();
    if (change === "stop") f.recovery.stop();
    if (change === "revoke") f.revoke();
    if (change === "retarget") f.mutateRegistry("retarget");
    if (change === "intent") f.record.restartRecovery = { turnId: "newer-task" };
    f.releaseInitialization();
    await work;
    expect(f.initialized).not.toHaveBeenCalled();
    expect(f.started).not.toHaveBeenCalled();
    if (change === "intent") expect(f.failed).not.toHaveBeenCalled();
  },
);

test.each([
  { recovery: {}, expected: undefined },
  { recovery: { principalId: "paired", routingEntryBlocked: false }, expected: false },
  { recovery: { principalId: "paired", routingEntryBlocked: true }, expected: true },
  { recovery: { principalId: "legacy-pairing" }, expected: true },
])(
  "restart restores routing sender restrictions from $recovery",
  async ({ recovery, expected }) => {
    const f = await fixture();
    const streamAgent = vi.fn(async function* () {});
    const resume = createRestartRecoveryContinuation({
      getRecord: async () => ({ ...f.record, restartRecovery: recovery, owner: undefined }),
      manager: { streamAgent },
      warn: vi.fn(),
    });
    await resume(f.record.id, "Continue", {
      assertCanRun() {},
      async assertAdmissionCurrent() {},
    });
    expect(streamAgent).toHaveBeenCalledWith(
      f.record.id,
      "Continue",
      expect.objectContaining({ routingEntryBlocked: expected }),
    );
  },
);
