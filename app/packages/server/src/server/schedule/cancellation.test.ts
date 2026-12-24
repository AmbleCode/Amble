import { randomUUID } from "node:crypto";
import { ForegroundPromptStart } from "../agent/agent-run-state.js";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager, type ManagedAgent } from "../agent/agent-manager.js";
import { AgentStorage } from "../agent/agent-storage.js";
import {
  turnStoppedEarly,
  type AgentClient,
  type AgentSession,
  type AgentStreamEvent,
} from "../agent/agent-sdk-types.js";
import {
  scheduleRunClientMessageId,
  type ScheduleLiveRunAttempt,
} from "./live-run-cancellation.js";
import {
  ScheduleService,
  type AuthorizeScheduleRunCancellation,
  type ScheduleServiceOptions,
} from "./service.js";
import { ScheduleStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

interface ManagerInternals {
  agents: Map<string, ManagedAgent>;
  runForegroundMutation<T>(id: string, operation: () => Promise<T>): Promise<T>;
  drainSessionEvents(id: string): Promise<void>;
  accountContinuations: Map<string, unknown>;
}
interface ServiceInternals {
  liveRunAttempts: Map<string, ScheduleLiveRunAttempt>;
}
type CancelExpected = Parameters<
  NonNullable<ScheduleServiceOptions["agentManager"]["cancelAgentRunIfCurrent"]>
>[1];

async function fixture(
  options: {
    holdStart?: boolean;
    holdTerminal?: boolean;
    holdReceipt?: boolean;
    disposition?: "steered" | "out_of_band";
  } = {},
) {
  const directory = await createTempDir("amble-schedule-cancel-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(directory, "agents"), logger);
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const nativeStart = gate();
  const releaseStart = gate();
  const waitEntered = gate();
  const releaseWait = gate();
  const terminalEntered = gate();
  const releaseTerminal = gate();
  const receiptEntered = gate();
  const releaseReceipt = gate();
  let turnId = "";
  const emit = (event: AgentStreamEvent) => {
    for (const listener of listeners) listener(event);
  };
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: false,
    supportsReasoningStream: false,
    supportsToolInvocations: true,
  };
  const interrupt = vi.fn(async () => {
    emit({ type: "turn_canceled", provider: "codex", turnId, reason: "interrupted" });
  });
  const session: AgentSession = {
    id: "schedule-cancel-session",
    provider: "codex",
    capabilities,
    run: async () => {
      throw new Error("Unexpected provider run");
    },
    startTurn: async () => {
      nativeStart.resolve();
      if (options.holdStart) await releaseStart.promise;
      return { turnId: (turnId = randomUUID()) };
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: "schedule-cancel-session" }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: "schedule-cancel-session" }),
    interrupt,
    close: async () => {},
    steerActiveTurn: async () => ({ status: "accepted" }),
  };
  const client: AgentClient = {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    fetchCatalog: async () => ({ models: [], modes: [] }),
    createSession: async () => session,
    resumeSession: async () => session,
  };
  const manager = new AgentManager({ clients: { codex: client }, registry: storage, logger });
  const agent = await manager.createAgent({ provider: "codex", cwd: directory }, undefined, {
    workspaceId: "original-workspace",
  });
  const managerInternal = manager as unknown as ManagerInternals;
  const originalStreamAgent = manager.streamAgent.bind(manager);
  const dispatch = vi.spyOn(manager, "streamAgent");
  if (options.holdTerminal)
    dispatch.mockImplementation((id, prompt, runOptions) => {
      const original = originalStreamAgent(id, prompt, runOptions);
      return (async function* () {
        for await (const event of original) {
          if (
            event.type === "turn_completed" ||
            event.type === "turn_canceled" ||
            event.type === "turn_failed"
          ) {
            terminalEntered.resolve();
            await releaseTerminal.promise;
          }
          yield event;
        }
      })();
    });
  const expectedCancel = vi.spyOn(manager, "cancelAgentRunIfCurrent");
  const legacyCancel = vi.spyOn(manager, "cancelAgentRun");
  const initialize = vi.spyOn(manager, "resumeAgentFromPersistence");
  const validation = vi.spyOn(
    manager as unknown as { abortImageValidations(id: string): void },
    "abortImageValidations",
  );
  // Keep the existing outcome owner pending so cancelRun's own writes can be isolated.
  vi.spyOn(manager, "waitForAgentEvent").mockImplementation(async () => {
    waitEntered.resolve();
    await releaseWait.promise;
    return { status: "idle", permission: null, lastMessage: "Existing owner result" };
  });
  if (options.disposition === "steered") {
    vi.spyOn(manager, "steerOrReplaceActiveTurn").mockResolvedValue({ status: "steered" });
  }
  if (options.disposition === "out_of_band")
    vi.spyOn(manager, "tryRunOutOfBand").mockReturnValue(true);
  const recordRunReceipt = vi.fn(async () => {
    if (options.holdReceipt) {
      receiptEntered.resolve();
      await releaseReceipt.promise;
    }
  });
  const serviceOptions: ScheduleServiceOptions = {
    ambleHome: directory,
    logger,
    agentManager: manager,
    agentStorage: storage,
    now: () => new Date("2026-01-01T00:00:00.000Z"),
    recordRunReceipt,
    createAgent: async () => {
      throw new Error("Unexpected agent creation");
    },
    createDirectoryWorkspace: async () => {
      throw new Error("Unexpected workspace creation");
    },
    createAmbleWorktreeWorkspace: async () => {
      throw new Error("Unexpected worktree creation");
    },
    archiveWorkspace: async () => {
      throw new Error("Unexpected workspace archive");
    },
  };
  const service = new ScheduleService(serviceOptions);
  const store = new ScheduleStore(join(directory, "schedules"), logger);
  const schedule = await service.create({
    prompt: "Check this conversation",
    taskMode: "debug",
    cadence: { type: "every", everyMs: 60_000 },
    runOnCreate: false,
    target: { type: "agent", agentId: agent.id },
  });
  let running: Promise<unknown> | undefined;
  const otherStreams: AsyncGenerator<AgentStreamEvent>[] = [];
  const start = async () => {
    running = service.runOnce(schedule.id);
    await waitEntered.promise;
    return (await service.inspect(schedule.id)).runs[0]!;
  };
  const current = () =>
    (service as unknown as ServiceInternals).liveRunAttempts.values().next().value?.current();
  const waitForCapability = async () => {
    await vi.waitFor(() => expect(current()).toBeTruthy());
  };
  const complete = async () => {
    emit({ type: "turn_completed", provider: "codex", turnId });
    await managerInternal.drainSessionEvents(agent.id);
  };
  const caller = (principal: string) => {
    let allowed = true;
    const authorize: AuthorizeScheduleRunCancellation = vi.fn(async (scope) => {
      expect(scope).toEqual({
        scheduleId: schedule.id,
        runId: expect.any(String),
        agentId: agent.id,
        workspaceId: "original-workspace",
      });
      expect(Object.isFrozen(scope)).toBe(true);
      const assertCurrent = () => {
        if (!allowed) throw new Error(`CANCEL_DENIED:${principal}`);
      };
      assertCurrent();
      return { assertCurrent };
    });
    return {
      authorize,
      revoke: () => {
        allowed = false;
      },
    };
  };
  onTestFinished(async () => {
    releaseStart.resolve();
    releaseWait.resolve();
    releaseTerminal.resolve();
    releaseReceipt.resolve();
    manager.prepareForShutdown();
    await complete();
    await running;
    for (const stream of otherStreams) await stream.return(undefined);
    await service.stop();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    await removeTempDir(directory);
  });
  return {
    service,
    serviceOptions,
    store,
    manager,
    managerInternal,
    agent,
    storage,
    schedule,
    start,
    current,
    waitForCapability,
    complete,
    caller,
    nativeStart,
    releaseStart,
    releaseWait,
    dispatch,
    expectedCancel,
    legacyCancel,
    initialize,
    validation,
    interrupt,
    recordRunReceipt,
    emit,
    otherStreams,
    terminalEntered,
    releaseTerminal,
    receiptEntered,
    releaseReceipt,
    runPromise: () => running,
    turn: () => turnId,
  };
}

test("only the observed foreground dispatch receives its stable persisted schedule/run identity", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const caller = f.caller("A");
  const expectedId = scheduleRunClientMessageId(f.schedule.id, run.id);
  expect(f.dispatch).toHaveBeenCalledWith(
    f.agent.id,
    expect.stringMatching(/^Schedule fired[\s\S]*\n\n\{"version":1,[\s\S]*<amble-message /),
    expect.objectContaining({
      clientMessageId: expectedId,
      taskMode: "debug",
      goalUserRequest: false,
    }),
    expect.any(ForegroundPromptStart),
  );
  f.expectedCancel.mockImplementation(async (_id, expected) => {
    const admission = expected as CancelExpected;
    await admission.assertAdmissionCurrent();
    admission.assertCurrent();
    return { status: "refused" };
  });
  expect(await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, caller.authorize)).toEqual(
    { status: "refused" },
  );
  expect(f.expectedCancel).toHaveBeenCalledWith(
    f.agent.id,
    expect.objectContaining({
      clientMessageId: expectedId,
      turnId: f.turn(),
      assertAdmissionCurrent: expect.any(Function),
      assertCurrent: expect.any(Function),
    }),
  );
  expect(caller.authorize).toHaveBeenCalledTimes(2);
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.legacyCancel).not.toHaveBeenCalled();
});

test("missing requesting-caller authority is explicitly unavailable", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  expect(await f.service.cancelRun({ id: f.schedule.id, runId: run.id })).toEqual({
    status: "unavailable",
  });
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
});

test.each(["marker", "method"] as const)(
  "an unsupported %s never falls back to legacy cancellation",
  async (missing) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    Object.defineProperty(
      f.manager,
      missing === "marker" ? "supportsExpectedRunCancellationAdmission" : "cancelAgentRunIfCurrent",
      { configurable: true, value: missing === "marker" ? false : undefined },
    );
    expect(
      await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
    ).toEqual({ status: "unavailable" });
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.legacyCancel).not.toHaveBeenCalled();
  },
);

test("a pending native start has no cancellable ownership", async () => {
  const f = await fixture({ holdStart: true });
  const run = await f.start();
  await f.nativeStart.promise;
  expect(
    await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
  ).toEqual({ status: "not_current" });
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
  f.releaseStart.resolve();
  await f.waitForCapability();
});

test.each(["schedule", "run"] as const)(
  "a different %s cannot reuse a live capability",
  async (changed) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    expect(
      await f.service.cancelRun(
        {
          id: changed === "schedule" ? "other-schedule" : f.schedule.id,
          runId: changed === "run" ? "other-run" : run.id,
        },
        f.caller("A").authorize,
      ),
    ).toEqual({ status: "not_current" });
    expect(f.expectedCancel).not.toHaveBeenCalled();
    expect(f.interrupt).not.toHaveBeenCalled();
  },
);

test("another service cannot reconstruct cancellation from a stored running row", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const restored = new ScheduleService(f.serviceOptions);
  expect((await restored.inspect(f.schedule.id)).runs[0]?.status).toBe("running");
  expect(
    await restored.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
  ).toEqual({ status: "not_current" });
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.initialize).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
});

test("distinct caller B cannot restore caller A's revoked cancellation authority", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const a = f.caller("A");
  const b = f.caller("B");
  a.revoke();
  await expect(
    f.service.cancelRun({ id: f.schedule.id, runId: run.id }, a.authorize),
  ).rejects.toThrow("CANCEL_DENIED:A");
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
  f.expectedCancel.mockImplementation(async (_id, expected) => {
    const admission = expected as CancelExpected;
    await admission.assertAdmissionCurrent();
    admission.assertCurrent();
    return { status: "refused" };
  });
  expect(await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, b.authorize)).toEqual({
    status: "refused",
  });
  expect(a.authorize).toHaveBeenCalledTimes(1);
  expect(b.authorize).toHaveBeenCalledTimes(2);
  expect(f.validation).not.toHaveBeenCalled();
  expect(f.legacyCancel).not.toHaveBeenCalled();
});

test("caller revocation while queued is denied before validation, account or native cancellation", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const entered = gate();
  const release = gate();
  const a = f.caller("A");
  const originalContinuation = f.managerInternal.accountContinuations.get(f.agent.id);
  const blocker = f.managerInternal.runForegroundMutation(f.agent.id, async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  const result = f.service.cancelRun({ id: f.schedule.id, runId: run.id }, a.authorize);
  const rejected = expect(result).rejects.toThrow("CANCEL_DENIED:A");
  try {
    await vi.waitFor(() => expect(f.expectedCancel).toHaveBeenCalledOnce());
    a.revoke();
  } finally {
    release.resolve();
  }
  await blocker;
  await rejected;
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.validation).not.toHaveBeenCalled();
  expect(f.legacyCancel).not.toHaveBeenCalled();
  expect(f.managerInternal.accountContinuations.get(f.agent.id)).toBe(originalContinuation);
  expect((await f.service.inspect(f.schedule.id)).runs[0]?.status).toBe("running");
});

test("revocation after async admission is denied by the final synchronous caller fence", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const a = f.caller("A");
  const originalContinuation = f.managerInternal.accountContinuations.get(f.agent.id);
  f.expectedCancel.mockImplementation(async (_id, expected) => {
    const admission = expected as CancelExpected;
    await admission.assertAdmissionCurrent();
    a.revoke();
    admission.assertCurrent();
    return { status: "refused" };
  });
  await expect(
    f.service.cancelRun({ id: f.schedule.id, runId: run.id }, a.authorize),
  ).rejects.toThrow("CANCEL_DENIED:A");
  expect(f.managerInternal.accountContinuations.get(f.agent.id)).toBe(originalContinuation);
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.validation).not.toHaveBeenCalled();
});

test.each(["workspace", "terminal"] as const)(
  "queued cancellation rereads a changed stored %s",
  async (changed) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    const entered = gate();
    const release = gate();
    const blocker = f.managerInternal.runForegroundMutation(f.agent.id, async () => {
      entered.resolve();
      await release.promise;
    });
    await entered.promise;
    const result = f.service.cancelRun(
      { id: f.schedule.id, runId: run.id },
      f.caller("A").authorize,
    );
    try {
      await vi.waitFor(() => expect(f.expectedCancel).toHaveBeenCalledOnce());
      await f.store.update(f.schedule.id, (schedule) => ({
        ...schedule,
        runs: schedule.runs.map((entry) => {
          if (entry.id !== run.id) return entry;
          if (changed === "workspace") return { ...entry, workspaceId: "different-workspace" };
          return {
            ...entry,
            status: "failed",
            endedAt: entry.startedAt,
            error: "Original recorded failure",
          };
        }),
      }));
    } finally {
      release.resolve();
    }
    await blocker;
    const saved = await f.service.inspect(f.schedule.id);
    expect(await result).toEqual({ status: "not_current" });
    expect(await f.service.inspect(f.schedule.id)).toEqual(saved);
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.validation).not.toHaveBeenCalled();
  },
);

test.each(["stored-agent", "live-agent"] as const)(
  "a changed %s workspace cannot redirect cancellation",
  async (changed) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    if (changed === "stored-agent") {
      await f.storage.upsert({
        ...(await f.storage.get(f.agent.id))!,
        workspaceId: "different-workspace",
      });
    } else {
      // getAgent returns a shallow snapshot; changing it cannot change live scope.
      const snapshot = f.manager.getAgent(f.agent.id)!;
      const liveAgent = f.managerInternal.agents.get(f.agent.id)!;
      expect(snapshot).not.toBe(liveAgent);
      snapshot.workspaceId = "snapshot-only-workspace";
      expect(f.manager.getAgent(f.agent.id)?.workspaceId).toBe("original-workspace");
      liveAgent.workspaceId = "different-workspace";
    }
    // Prove which authority changed before asserting the cancellation denial.
    expect(f.manager.getAgent(f.agent.id)?.workspaceId).toBe(
      changed === "live-agent" ? "different-workspace" : "original-workspace",
    );
    expect((await f.storage.get(f.agent.id))?.workspaceId).toBe(
      changed === "stored-agent" ? "different-workspace" : "original-workspace",
    );
    const saved = await f.service.inspect(f.schedule.id);
    const originalContinuation = f.managerInternal.accountContinuations.get(f.agent.id);
    expect(
      await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
    ).toEqual({ status: "not_current" });
    expect(f.expectedCancel).not.toHaveBeenCalled();
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.legacyCancel).not.toHaveBeenCalled();
    expect(f.validation).not.toHaveBeenCalled();
    expect(f.managerInternal.accountContinuations.get(f.agent.id)).toBe(originalContinuation);
    expect(await f.service.inspect(f.schedule.id)).toEqual(saved);
  },
);

test("a completed attempt never grants cancellation of a replacement foreground turn", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  const entered = gate();
  const release = gate();
  const blocker = f.managerInternal.runForegroundMutation(f.agent.id, async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  const result = f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize);
  try {
    await vi.waitFor(() => expect(f.expectedCancel).toHaveBeenCalledOnce());
    await f.complete();
    await vi.waitFor(() => expect(f.current()).toBeNull());
    const replacement = f.manager.streamAgent(f.agent.id, "Unrelated work", {
      clientMessageId: "unrelated-request",
    });
    f.otherStreams.push(replacement);
    await replacement.next();
  } finally {
    release.resolve();
  }
  await blocker;
  const newerTurn = f.turn();
  const newerContinuation = f.managerInternal.accountContinuations.get(f.agent.id);
  expect(await result).toEqual({ status: "not_current" });
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(newerTurn);
  expect(f.managerInternal.accountContinuations.get(f.agent.id)).toBe(newerContinuation);
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.validation).not.toHaveBeenCalled();
});

test.each(["turn_canceled", "turn_failed"] as const)(
  "canonical %s revokes the exact attempt without inventing a saved result",
  async (terminal) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    const before = await f.service.inspect(f.schedule.id);
    f.emit(
      terminal === "turn_canceled"
        ? { type: "turn_canceled", provider: "codex", turnId: f.turn(), reason: "interrupted" }
        : {
            type: "turn_failed",
            provider: "codex",
            turnId: f.turn(),
            error: "Original provider failure",
          },
    );
    await f.managerInternal.drainSessionEvents(f.agent.id);
    await vi.waitFor(() => expect(f.current()).toBeNull());
    expect(
      await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
    ).toEqual({ status: "not_current" });
    expect(await f.service.inspect(f.schedule.id)).toEqual(before);
    expect(f.expectedCancel).not.toHaveBeenCalled();
    expect(f.interrupt).not.toHaveBeenCalled();
  },
);

test("a later steer does not grant the schedule ownership of the amended turn", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  await f.manager.steerAgentRun(f.agent.id, "Unrelated amendment", {
    clientMessageId: "another-request",
  });
  expect(
    await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
  ).toEqual({ status: "not_current" });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.validation).not.toHaveBeenCalled();
});

test.each(["steered", "out_of_band"] as const)(
  "a %s dispatch never acquires foreground cancellation ownership",
  async (disposition) => {
    const f = await fixture({ disposition });
    const run = await f.start();
    expect(
      await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
    ).toEqual({ status: "not_current" });
    expect(f.dispatch).not.toHaveBeenCalled();
    expect(f.expectedCancel).not.toHaveBeenCalled();
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.legacyCancel).not.toHaveBeenCalled();
  },
);

test.each(["settled", "refused", "not_current"] as const)(
  "a %s cancellation reply never fabricates a run outcome or changes recurrence",
  async (status) => {
    const f = await fixture();
    const run = await f.start();
    await f.waitForCapability();
    const before = await f.service.inspect(f.schedule.id);
    const receipts = f.recordRunReceipt.mock.calls.length;
    f.expectedCancel.mockImplementation(async (_id, expected) => {
      const admission = expected as CancelExpected;
      await admission.assertAdmissionCurrent();
      admission.assertCurrent();
      return { status };
    });
    expect(
      await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
    ).toEqual({ status });
    expect(await f.service.inspect(f.schedule.id)).toEqual(before);
    expect(f.recordRunReceipt).toHaveBeenCalledTimes(receipts);
    expect(f.dispatch).toHaveBeenCalledOnce();
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.legacyCancel).not.toHaveBeenCalled();
  },
);

test("stopping the schedule service revokes live capabilities without stopping another owner", async () => {
  const f = await fixture();
  const run = await f.start();
  await f.waitForCapability();
  await f.service.stop();
  expect(
    await f.service.cancelRun({ id: f.schedule.id, runId: run.id }, f.caller("A").authorize),
  ).toEqual({ status: "not_current" });
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
});

test("stop fences a reserved execution still awaiting its receipt, while a fresh invocation can own a new turn", async () => {
  const f = await fixture({ holdReceipt: true });
  const starting = f.start();
  await f.receiptEntered.promise;
  expect(f.dispatch).not.toHaveBeenCalled();
  await f.service.stop();
  f.releaseReceipt.resolve();
  const obsoleteRun = await starting;
  await vi.waitFor(() =>
    expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBeTruthy(),
  );
  expect(f.current()).toBeFalsy();
  expect(
    await f.service.cancelRun(
      { id: f.schedule.id, runId: obsoleteRun.id },
      f.caller("A").authorize,
    ),
  ).toEqual({ status: "not_current" });
  expect(f.expectedCancel).not.toHaveBeenCalled();
  expect(f.legacyCancel).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();

  f.releaseWait.resolve();
  await f.complete();
  await f.runPromise();
  // A stopped service dispatches nothing; once it starts again a fresh invocation owns a new turn.
  await f.service.start();
  const freshStarting = f.start();
  await f.waitForCapability();
  await freshStarting;
  const freshRun = (await f.service.inspect(f.schedule.id)).runs.at(-1)!;
  expect(freshRun.id).not.toBe(obsoleteRun.id);
  expect(f.current()?.scope.runId).toBe(freshRun.id);
  f.expectedCancel.mockImplementation(async (_id, expected) => {
    const admission = expected as CancelExpected;
    await admission.assertAdmissionCurrent();
    admission.assertCurrent();
    return { status: "refused" };
  });
  expect(
    await f.service.cancelRun({ id: f.schedule.id, runId: freshRun.id }, f.caller("A").authorize),
  ).toEqual({ status: "refused" });
  expect(f.expectedCancel).toHaveBeenCalledOnce();
  expect(f.dispatch).toHaveBeenCalledTimes(2);
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.legacyCancel).not.toHaveBeenCalled();
});

test.each([
  {
    terminal: "turn_canceled",
    stoppedEarly: false,
    expected: { status: "failed", error: "SCHEDULE_RUN_CANCELED" },
  },
  {
    terminal: "turn_completed",
    stoppedEarly: false,
    expected: { status: "succeeded", error: null },
  },
  {
    terminal: "turn_completed",
    stoppedEarly: true,
    expected: { status: "failed", error: "SCHEDULE_RUN_STOPPED_EARLY: The turn stopped early." },
  },
] as const)(
  "early idle waits for the original receipt before saving $expected.status ($expected.error)",
  async ({ terminal, stoppedEarly, expected }) => {
    const f = await fixture({ holdTerminal: true });
    const run = await f.start();
    await f.waitForCapability();
    let returned = false;
    const completed = f.runPromise()!.then(() => {
      returned = true;
      return undefined;
    });
    f.releaseWait.resolve();
    f.emit(
      terminal === "turn_canceled"
        ? { type: "turn_canceled", provider: "codex", turnId: f.turn(), reason: "interrupted" }
        : {
            type: "turn_completed",
            provider: "codex",
            turnId: f.turn(),
            ...(stoppedEarly ? { [turnStoppedEarly]: true } : {}),
          },
    );
    await f.managerInternal.drainSessionEvents(f.agent.id);
    await f.terminalEntered.promise;
    expect(returned).toBe(false);
    expect((await f.service.inspect(f.schedule.id)).runs[0]).toMatchObject({
      id: run.id,
      status: "running",
      endedAt: null,
    });
    f.releaseTerminal.resolve();
    await completed;
    expect((await f.service.inspect(f.schedule.id)).runs[0]).toMatchObject({
      id: run.id,
      ...expected,
    });
    expect(f.expectedCancel).not.toHaveBeenCalled();
    expect(f.interrupt).not.toHaveBeenCalled();
  },
);
