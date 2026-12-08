import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { AgentProviderSchema } from "@getpaseo/protocol/provider-manifest";
import { HarnessExperimentService } from "./service.js";
import { admitHarnessExperiment } from "./admission.js";
import { HarnessEvidenceAdaptation } from "../runtime/index.js";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import type {
  AgentClient,
  AgentRunOptions,
  AgentSession,
  AgentStreamEvent,
} from "../../../../server/agent/agent-sdk-types.js";
import type { HarnessExperimentBinding } from "../runtime/index.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
// Harness experiments run only on a managed remote model runtime; hosted Amble AI was removed.
async function fixture(provider = "remote-managed", managedRemote = provider === "remote-managed") {
  const id = randomUUID();
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: false,
  };
  const startTurn = vi.fn(async (_prompt, _options) => {
    const turnId = randomUUID();
    setImmediate(() => {
      for (const callback of listeners) callback({ type: "turn_started", provider, turnId });
      for (const callback of listeners) callback({ type: "turn_completed", provider, turnId });
    });
    return { turnId };
  });
  const session: AgentSession = {
    id,
    provider,
    capabilities,
    startTurn,
    run: async () => ({ sessionId: id, finalText: "", timeline: [] }),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider, sessionId: id, model: "selected-model" }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider, sessionId: id }),
    interrupt: async () => {},
    close: async () => {},
  };
  const createSession = vi.fn(async () => session);
  const client: AgentClient = {
    provider,
    capabilities,
    isAvailable: async () => true,
    createSession,
    resumeSession: async () => session,
    fetchCatalog: async () => ({ models: [], modes: [] }),
  };
  const manager = new AgentManager({
    clients: { [provider]: client },
    providerDefinitions: {
      [provider]: {
        enabled: true,
        isRemoteModel: provider.startsWith("remote-"),
        supportsHarnessExperiments: managedRemote,
      },
    },
    logger: createTestLogger(),
    agentStreamCoalesceWindowMs: 0,
  });
  const agent = await manager.createAgent(
    {
      provider,
      cwd: process.cwd(),
      model: "selected-model",
    },
    undefined,
    { workspaceId: undefined },
  );
  return {
    manager,
    agent,
    createSession,
    startTurn,
    close: async () => {
      manager.prepareForShutdown();
      await manager.closeAgent(agent.id);
      await manager.flushForShutdown();
    },
  };
}
const binding = (): HarnessExperimentBinding => ({
  version: 1,
  signal: new AbortController().signal,
  assertCurrent: vi.fn(async () => {}),
  report: vi.fn(),
});
test("real manager resolves current foreground admission once and sends only the bound runtime interface", async () => {
  const f = await fixture();
  const bound = binding();
  const resolve = vi.fn(async () => bound);
  try {
    await f.manager.runAgent(f.agent.id, "ordinary human task", {
      resolveHarnessExperiment: resolve,
    });
    expect(resolve).toHaveBeenCalledOnce();
    const options = f.startTurn.mock.calls[0]![1] as AgentRunOptions;
    expect(options.harnessExperiment).toBe(bound);
    expect(options.resolveHarnessExperiment).toBeUndefined();
    expect(bound.assertCurrent).toHaveBeenCalled();
  } finally {
    await f.close();
  }
});
test("missing, automatic, restored and native-provider admissions remain baseline even with a forged direct binding", async () => {
  for (const provider of ["remote-managed", "codex", "remote-native-opencode"]) {
    const f = await fixture(provider);
    const bound = binding();
    const resolve = vi.fn(async () => bound);
    try {
      for (const options of [
        { harnessExperiment: bound },
        { resolveHarnessExperiment: resolve, goalUserRequest: false },
        { resolveHarnessExperiment: resolve, isRestartRecovery: true },
      ])
        await f.manager.runAgent(f.agent.id, "baseline", options);
      expect(resolve).not.toHaveBeenCalled();
      for (const [, options] of f.startTurn.mock.calls) {
        expect(options?.harnessExperiment).toBeUndefined();
        expect(options?.resolveHarnessExperiment).toBeUndefined();
      }
      if (provider !== "remote-managed") {
        await f.manager.runAgent(f.agent.id, "native unsupported", {
          resolveHarnessExperiment: resolve,
        });
        expect(resolve).not.toHaveBeenCalled();
      }
    } finally {
      await f.close();
    }
  }
});
test("managed remote capability admits the binding independently of broad remote authorization", async () => {
  const f = await fixture("remote-managed", true);
  const bound = binding();
  const resolve = vi.fn(async () => bound);
  try {
    expect(f.manager.isRemoteModelProvider("remote-managed")).toBe(true);
    expect(f.manager.supportsHarnessExperiments("remote-managed")).toBe(true);
    await f.manager.runAgent(f.agent.id, "managed remote", { resolveHarnessExperiment: resolve });
    expect(resolve).toHaveBeenCalledOnce();
    expect(f.startTurn.mock.calls[0]![1].harnessExperiment).toBe(bound);
  } finally {
    await f.close();
  }
});
test("revocation while lazy consent admission awaits prevents provider dispatch", async () => {
  const f = await fixture();
  const entered = deferred(),
    release = deferred();
  let allowed = true;
  try {
    const pending = f.manager.runAgent(f.agent.id, "never dispatched", {
      resolveHarnessExperiment: async () => {
        entered.resolve();
        await release.promise;
        return binding();
      },
      assertCanRun: () => {
        if (!allowed) throw new Error("HARNESS_EXPERIMENT_DENIED");
      },
    });
    const denied = expect(pending).rejects.toThrow("HARNESS_EXPERIMENT_DENIED");
    await entered.promise;
    allowed = false;
    release.resolve();
    await denied;
    expect(f.startTurn).not.toHaveBeenCalled();
  } finally {
    release.resolve();
    await f.close();
  }
});

// Opaque wire input, not a WorkBuddy ProviderKind or an imported runner.
test("unregistered WorkBuddy runtime is denied before dispatch with enabled Harness2 consent and an approved control", async () => {
  let stored: unknown = null;
  const authority = vi.fn(() => {});
  const service = new HarnessExperimentService({
    read: async () => structuredClone(stored),
    write: async (next) => {
      stored = structuredClone(next);
    },
    getProject: async (id) => (id === "p" ? {} : null),
  });
  const f = await fixture("remote-managed");
  const bind = vi.spyOn(service, "bind");
  const resolve = vi.fn(() => service.bind("owner", "p", authority));
  const propose = vi.fn(async () => ({
    text: JSON.stringify({ version: 1, bytesPerSource: 1024, excerpt: "head-tail" }),
  }));
  const ordinaryStart = f.startTurn.getMockImplementation()!;
  f.startTurn.mockImplementationOnce(async (prompt, options) => {
    const admittedBinding = (options as AgentRunOptions | undefined)?.harnessExperiment;
    if (!admittedBinding) throw new Error("APPROVED_CONTROL_WAS_NOT_ADMITTED");
    expect(admittedBinding.harness).toBe("harness2");
    const runtime = new HarnessEvidenceAdaptation(
      admittedBinding,
      "remote-managed",
      "selected-model",
      new AbortController().signal,
      "Find retainKey",
    );
    expect(runtime.forMode("plan")).toBe(runtime);
    for (let index = 0; index < 6; index++) {
      runtime.observeRead(
        `observed-${index}`,
        `src/${index}.ts`,
        "x".repeat(2000) + "retainKey" + "y".repeat(3000) + "retainKey",
      );
    }
    await runtime.prepare(propose);
    await runtime.finish();
    return ordinaryStart(prompt, options);
  });
  try {
    await service.setSelection("owner", "p", true, "harness2", authority);
    await f.manager.runAgent(f.agent.id, "Find retainKey", {
      goalUserRequest: true,
      assertCanRun: authority,
      resolveHarnessExperiment: resolve,
    });
    expect(f.createSession).toHaveBeenCalledOnce();
    expect(f.startTurn).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledOnce();
    expect(bind).toHaveBeenCalledOnce();
    expect(propose).toHaveBeenCalledTimes(2);
    expect(authority).toHaveBeenCalled();
    expect(await service.getSelection("owner", "p", authority)).toMatchObject({
      enabled: true,
      harness: "harness2",
      lastReport: { outcome: "candidate", proposals: 2 },
    });
    f.createSession.mockClear();
    f.startTurn.mockClear();
    resolve.mockClear();
    bind.mockClear();
    propose.mockClear();

    // The real schema accepts open provider IDs; the configured-client guard
    // supplies the rejection. There is no licensed-runner identity schema here.
    const restricted = AgentProviderSchema.parse("workbuddy");
    expect(f.manager.supportsHarnessExperiments(restricted)).toBe(false);
    expect(
      await admitHarnessExperiment(
        { goalUserRequest: true, resolveHarnessExperiment: resolve },
        f.manager.supportsHarnessExperiments(restricted),
      ),
    ).toBeUndefined();
    await expect(
      f.manager.createAgent(
        { provider: restricted, cwd: process.cwd(), model: "selected-model", modeId: "plan" },
        undefined,
        { workspaceId: undefined },
      ),
    ).rejects.toThrow("Unknown provider 'workbuddy'");
    expect(resolve).not.toHaveBeenCalled();
    expect(bind).not.toHaveBeenCalled();
    expect(propose).not.toHaveBeenCalled();
    expect(f.createSession).not.toHaveBeenCalled();
    expect(f.startTurn).not.toHaveBeenCalled();
    expect(await service.getSelection("owner", "p", authority)).toMatchObject({
      enabled: true,
      harness: "harness2",
      lastReport: { outcome: "candidate", proposals: 2 },
    });
  } finally {
    await f.close();
    await service.dispose();
  }
});
