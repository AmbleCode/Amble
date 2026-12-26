import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { AgentManager } from "./agent-manager.js";
import type {
  AgentClient,
  AgentLaunchContext,
  AgentSession,
  AgentSessionConfig,
} from "./agent-sdk-types.js";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((finish) => {
    resolve = finish;
  });
  return { promise, resolve };
}

async function nextEventLoop() {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

async function fixture(options: { rejectFactory?: boolean; holdActivation?: boolean } = {}) {
  const directory = await createTempDir("amble-manager-startup-cleanup-", { cleanup: "manual" });
  const id = "00000000-0000-4000-8000-000000000022";
  const config: AgentSessionConfig = { provider: "codex", cwd: directory };
  const opening = {
    workspaceId: "fixture-workspace",
    owner: { kind: "device" as const, principalId: "fixture-owner" },
  };
  const capabilities: AgentClient["capabilities"] = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: true,
    supportsMcpServers: true,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  const actualClosure = gate();
  const activationEntered = gate();
  const allowActivation = gate();
  const closeConfirmed = vi.fn(() => actualClosure.promise);
  const close = vi.fn(async () => {});
  const persistence = { provider: "codex", sessionId: "fixture-native-thread" };
  const session: AgentSession = {
    provider: "codex",
    id: persistence.sessionId,
    capabilities,
    run: async () => {
      throw new Error("No model run expected");
    },
    startTurn: async () => {
      throw new Error("No model turn expected");
    },
    subscribe: () => () => {},
    async *streamHistory() {},
    activateAfterRegistration: async () => {
      activationEntered.resolve();
      if (options.holdActivation) await allowActivation.promise;
    },
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: persistence.sessionId }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => persistence,
    interrupt: async () => {},
    close,
  };
  async function open(context?: AgentLaunchContext): Promise<AgentSession> {
    if (!context?.startupCleanup) throw new Error("Missing host startup owner");
    const lease = context.startupCleanup.reserve("fixture-home/native-thread");
    lease.bind(session, closeConfirmed);
    if (options.rejectFactory) {
      lease.quarantine();
      throw new Error("Fixture factory failed while cleanup remains owned");
    }
    return session;
  }
  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    fetchCatalog: async () => ({ models: [], modes: [] }),
    createSession: async (_config, context) => open(context),
    resumeSession: async (_handle, _config, context) => open(context),
  };
  const providerDefinitions = { codex: { enabled: true } };
  const manager = new AgentManager({
    clients: { codex: client },
    providerDefinitions,
    logger: createTestLogger(),
  });
  const registrations: Promise<unknown>[] = [];
  function track<T>(operation: Promise<T>): Promise<T> {
    registrations.push(operation);
    return operation;
  }
  onTestFinished(async () => {
    allowActivation.resolve();
    actualClosure.resolve();
    manager.prepareForShutdown();
    await Promise.allSettled(registrations);
    if (manager.getAgent(id)) await manager.closeAgent(id);
    await manager.flushForShutdown();
    if (
      path.dirname(directory) !== path.resolve(tmpdir()) ||
      !path.basename(directory).startsWith("amble-manager-startup-cleanup-")
    )
      throw new Error("Invalid temporary target");
    await removeTempDir(directory);
  });
  return {
    id,
    manager,
    client,
    providerDefinitions,
    close,
    closeConfirmed,
    actualClosure,
    activationEntered,
    allowActivation,
    create: () => track(manager.createAgent(config, id, opening)),
    resume: () => track(manager.resumeAgentFromPersistence(persistence, config, id, opening)),
  };
}

test("Manager retains failed factory cleanup across provider registry replacement", async () => {
  const f = await fixture({ rejectFactory: true });
  await expect(f.create()).rejects.toThrow("Fixture factory failed");
  const replacementCreate = vi.fn(f.client.createSession);
  f.manager.updateProviderRegistry({
    providerDefinitions: f.providerDefinitions,
    clients: { codex: { ...f.client, createSession: replacementCreate } },
  });

  await expect(f.create()).rejects.toThrow("still owned");
  expect(replacementCreate).toHaveBeenCalledOnce();
  expect(f.closeConfirmed).toHaveBeenCalledOnce();
  expect(f.manager.listAgents()).toEqual([]);
});

test.each(["stop", "close", "shutdown"] as const)(
  "Manager %s during deferred activation denies late startup adoption",
  async (action) => {
    const f = await fixture({ holdActivation: true });
    // Resume holds the real lifecycle queue through registration and activation.
    const creating = f.resume().then(
      () => null,
      (error: unknown) => error,
    );
    await f.activationEntered.promise;

    const cancellation = (() => {
      if (action === "stop") return f.manager.cancelAgentRun(f.id);
      if (action === "close") return f.manager.closeAgent(f.id);
      return Promise.resolve(f.manager.prepareForShutdown());
    })();
    const canceling = cancellation.then(
      () => null,
      (error: unknown) => error,
    );
    // Retirement must dispatch cleanup before the queued lifecycle can finish.
    expect(f.closeConfirmed).toHaveBeenCalledOnce();
    f.actualClosure.resolve();
    await nextEventLoop();
    // Actual closure cannot make this retired factory generation current again.
    f.allowActivation.resolve();

    expect(await creating).toBeInstanceOf(Error);
    expect(await canceling).toBeNull();
    expect(f.manager.listAgents()).toEqual([]);
    expect(f.close).toHaveBeenCalled();
  },
);

test("Manager shutdown drain retains actual closure after the factory result already failed", async () => {
  const f = await fixture({ rejectFactory: true });
  await expect(f.create()).rejects.toThrow("Fixture factory failed");
  f.manager.prepareForShutdown();
  let drained = false;
  const flushing = f.manager.flushForShutdown().then(() => {
    drained = true;
    return undefined;
  });
  // Give an incorrectly detached drain an entire event-loop turn to settle.
  await nextEventLoop();
  expect(drained).toBe(false);

  f.actualClosure.resolve();
  await flushing;
  expect(drained).toBe(true);
  expect(f.manager.listAgents()).toEqual([]);
});

test("Manager registration adopts startup ownership before ordinary runtime close", async () => {
  const f = await fixture();
  expect((await f.create()).id).toBe(f.id);
  await f.manager.closeAgent(f.id);

  expect(f.close).toHaveBeenCalledOnce();
  expect(f.closeConfirmed).not.toHaveBeenCalled();
});
