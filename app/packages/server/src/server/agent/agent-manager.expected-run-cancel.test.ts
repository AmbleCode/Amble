import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { multitaskRequestId } from "./multitask-team/index.js";
import type { AgentRunState, PendingForegroundRun } from "./agent-run-state.js";
import type {
  AgentClient,
  AgentSession,
  AgentStreamEvent,
  AgentPromptInput,
} from "./agent-sdk-types.js";

function gate() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

interface Continuation {
  switching: boolean;
  agent?: unknown;
}
interface Internals {
  runs: AgentRunState;
  accountContinuations: Map<string, Continuation>;
  foregroundRunOwners: WeakMap<
    PendingForegroundRun,
    { clientMessageId: string; continuation: Continuation }
  >;
  runForegroundMutation<T>(id: string, operation: () => Promise<T>): Promise<T>;
  drainSessionEvents(id: string): Promise<void>;
  abortImageValidations(id: string): void;
}

async function fixture(holdStart = false) {
  const directory = await mkdtemp(join(tmpdir(), "amble-expected-run-cancel-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(directory, "agents"), logger);
  const listeners = new Set<(event: AgentStreamEvent) => void>();
  const entered = gate();
  const release = gate();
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
  const respondToPermission = vi.fn(async () => {});
  const session: AgentSession = {
    id: "expected-run-session",
    provider: "codex",
    capabilities,
    run: async () => {
      throw new Error("Unexpected provider run");
    },
    startTurn: async () => {
      entered.resolve();
      if (holdStart) await release.promise;
      return { turnId: (turnId = randomUUID()) };
    },
    subscribe: (callback) => {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: "expected-run-session" }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission,
    describePersistence: () => ({ provider: "codex", sessionId: "expected-run-session" }),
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
  const internal = manager as unknown as Internals;
  const abortValidation = vi.spyOn(internal, "abortImageValidations");
  const streams: AsyncGenerator<AgentStreamEvent>[] = [];
  const observed: AgentStreamEvent[] = [];
  const unsubscribe = manager.subscribe(
    (event) => {
      if (event.type === "agent_stream") observed.push(event.event);
    },
    { agentId: agent.id, replayState: false },
  );
  const start = (clientMessageId?: string, taskMode?: "multitask") => {
    const stream = manager.streamAgent(agent.id, "Scheduled task", { clientMessageId, taskMode });
    streams.push(stream);
    return stream.next();
  };
  const complete = async () => {
    emit({ type: "turn_completed", provider: "codex", turnId });
    await internal.drainSessionEvents(agent.id);
    await streams.at(-1)!.return(undefined);
  };
  const requestPermission = async () => {
    emit({
      type: "permission_requested",
      provider: "codex",
      turnId,
      request: { id: "new-permission", provider: "codex", kind: "tool", name: "New turn tool" },
    });
    await internal.drainSessionEvents(agent.id);
  };
  onTestFinished(async () => {
    release.resolve();
    manager.prepareForShutdown();
    emit({ type: "turn_completed", provider: "codex", turnId });
    for (const stream of streams) await stream.return(undefined);
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    unsubscribe();
    await storage.flush();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    manager,
    session,
    internal,
    agent,
    start,
    complete,
    requestPermission,
    observed,
    respondToPermission,
    entered,
    release,
    interrupt,
    abortValidation,
    turn: () => turnId,
  };
}

test("the exact started request and turn use canonical interrupt without aborting input validation", async () => {
  const f = await fixture();
  expect(f.manager.supportsExpectedRunCancellationAdmission).toBe(true);
  await f.start("schedule:run-1");
  await expect(
    f.manager.cancelAgentRunIfCurrent(f.agent.id, {
      clientMessageId: "schedule:run-1",
      turnId: f.turn(),
    }),
  ).resolves.toEqual({ status: "settled" });
  expect(f.interrupt).toHaveBeenCalledOnce();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.has(f.agent.id)).toBe(false);
});

test.each([
  { clientMessageId: "other-request" },
  { clientMessageId: "schedule:run-1", turnId: "other-turn" },
  { clientMessageId: "" },
])("a mismatched expected identity has no cancellation effects: %j", async (expected) => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const original = f.internal.accountContinuations.get(f.agent.id);
  await expect(f.manager.cancelAgentRunIfCurrent(f.agent.id, expected)).resolves.toEqual({
    status: "not_current",
  });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(original);
});

test("pending native start is not cancelled or stripped of its continuation", async () => {
  const f = await fixture(true);
  const started = f.start("schedule:run-1");
  await f.entered.promise;
  const original = f.internal.accountContinuations.get(f.agent.id);
  await expect(
    f.manager.cancelAgentRunIfCurrent(f.agent.id, { clientMessageId: "schedule:run-1" }),
  ).resolves.toEqual({ status: "not_current" });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(original);
  f.release.resolve();
  await started;
});

test.each(["switching", "different-continuation", "missing-stamp", "changed-agent"] as const)(
  "%s cannot use an old run identity to interrupt",
  async (change) => {
    const f = await fixture();
    await f.start("schedule:run-1");
    const original = f.internal.accountContinuations.get(f.agent.id)!;
    const pending = f.internal.runs.getPendingRun(f.agent.id)!;
    const owner = f.internal.foregroundRunOwners.get(pending)!;
    const originalAgent = owner.continuation.agent;
    if (change === "switching") original.switching = true;
    if (change === "different-continuation")
      f.internal.accountContinuations.set(f.agent.id, { switching: false });
    if (change === "missing-stamp") f.internal.foregroundRunOwners.delete(pending);
    if (change === "changed-agent") {
      owner.continuation.agent = {};
    }
    const current = f.internal.accountContinuations.get(f.agent.id);
    await expect(
      f.manager.cancelAgentRunIfCurrent(f.agent.id, { clientMessageId: "schedule:run-1" }),
    ).resolves.toEqual({ status: "not_current" });
    expect(f.interrupt).not.toHaveBeenCalled();
    expect(f.abortValidation).not.toHaveBeenCalled();
    expect(f.internal.accountContinuations.get(f.agent.id)).toBe(current);
    original.switching = false;
    owner.continuation.agent = originalAgent;
  },
);

test("the expected-turn comparison happens after queued foreground mutations", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const entered = gate();
  const release = gate();
  const blocker = f.internal.runForegroundMutation(f.agent.id, async () => {
    entered.resolve();
    await release.promise;
    await f.complete();
    await f.start("newer-request");
  });
  await entered.promise;
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
  });
  release.resolve();
  await blocker;
  await expect(cancel).resolves.toEqual({ status: "not_current" });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.has(f.agent.id)).toBe(true);
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(f.turn());
});

test("a steered task does not inherit cancellation ownership of the original turn", async () => {
  const f = await fixture();
  await f.start("original-request");
  await f.manager.steerAgentRun(f.agent.id, "Another task", { clientMessageId: "schedule:run-1" });
  await expect(
    f.manager.cancelAgentRunIfCurrent(f.agent.id, { clientMessageId: "schedule:run-1" }),
  ).resolves.toEqual({ status: "not_current" });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
});

test("a late original interrupt ACK cannot cancel a newer turn, team, continuation or permission", async () => {
  const f = await fixture();
  await f.start("schedule:run-1", "multitask");
  const originalTurn = f.turn();
  const entered = gate();
  const release = gate();
  f.interrupt.mockImplementation(async () => {
    entered.resolve();
    await release.promise;
  });
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
    turnId: originalTurn,
  });
  await entered.promise;
  await f.complete();
  await f.start("newer-request", "multitask");
  await f.requestPermission();
  const newerTurn = f.turn();
  const newerContinuation = f.internal.accountContinuations.get(f.agent.id);
  const newerTeam = multitaskRequestId(f.manager, f.agent.id);
  expect(newerTeam).toBe(f.internal.runs.getPendingRun(f.agent.id)?.token);
  expect(f.manager.getAgent(f.agent.id)?.pendingPermissions.has("new-permission")).toBe(true);
  release.resolve();
  await expect(cancel).resolves.toEqual({ status: "settled" });
  expect(f.interrupt).toHaveBeenCalledOnce();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(newerTurn);
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(newerContinuation);
  expect(multitaskRequestId(f.manager, f.agent.id)).toBe(newerTeam);
  expect(f.manager.getAgent(f.agent.id)?.pendingPermissions.has("new-permission")).toBe(true);
  expect(f.respondToPermission).not.toHaveBeenCalled();
  expect(
    f.observed.filter((event) => event.type === "turn_canceled" && event.turnId === newerTurn),
  ).toEqual([]);
});

test("an unstamped or unknown agent cannot be cancelled by a reconstructed request ID", async () => {
  const f = await fixture();
  await f.start();
  await expect(
    f.manager.cancelAgentRunIfCurrent(f.agent.id, { clientMessageId: "schedule:run-1" }),
  ).resolves.toEqual({ status: "not_current" });
  await expect(
    f.manager.cancelAgentRunIfCurrent("unknown-agent", { clientMessageId: "schedule:run-1" }),
  ).resolves.toEqual({ status: "not_current" });
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
});

test("ordinary cancellation keeps its pre-queue validation cancellation behavior", async () => {
  const f = await fixture();
  await f.start("ordinary-request");
  await expect(f.manager.cancelAgentRun(f.agent.id)).resolves.toEqual({ status: "settled" });
  expect(f.abortValidation).toHaveBeenCalledWith(f.agent.id);
  expect(f.interrupt).toHaveBeenCalledOnce();
});

test("queued cancellation reauthorizes its caller before any cancellation effect", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const original = f.internal.accountContinuations.get(f.agent.id);
  const entered = gate();
  const release = gate();
  const blocker = f.internal.runForegroundMutation(f.agent.id, async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  let allowed = true;
  const authorize = vi.fn(async () => {
    if (!allowed) throw new Error("CALLER_REVOKED");
  });
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
    assertAdmissionCurrent: authorize,
  });
  const denied = expect(cancel).rejects.toThrow("CALLER_REVOKED");
  expect(authorize).not.toHaveBeenCalled();
  allowed = false;
  release.resolve();
  await blocker;
  await denied;
  expect(authorize).toHaveBeenCalledOnce();
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(original);
});

test("a final synchronous caller denial preserves the matched run and continuation", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const original = f.internal.accountContinuations.get(f.agent.id);
  const authorize = vi.fn(async () => {});
  await expect(
    f.manager.cancelAgentRunIfCurrent(f.agent.id, {
      clientMessageId: "schedule:run-1",
      assertAdmissionCurrent: authorize,
      assertCurrent: () => {
        throw new Error("SCOPE_CHANGED");
      },
    }),
  ).rejects.toThrow("SCOPE_CHANGED");
  expect(authorize).toHaveBeenCalledOnce();
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(original);
});

test("replacement during asynchronous admission cannot inherit the old cancellation", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const entered = gate();
  const release = gate();
  const assertCurrent = vi.fn();
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
    turnId: f.turn(),
    assertCurrent,
    assertAdmissionCurrent: async () => {
      entered.resolve();
      await release.promise;
    },
  });
  await entered.promise;
  await f.complete();
  await f.start("newer-request");
  const newerContinuation = f.internal.accountContinuations.get(f.agent.id);
  const newerTurn = f.turn();
  release.resolve();
  await expect(cancel).resolves.toEqual({ status: "not_current" });
  expect(assertCurrent).not.toHaveBeenCalled();
  expect(f.interrupt).not.toHaveBeenCalled();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.internal.accountContinuations.get(f.agent.id)).toBe(newerContinuation);
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(newerTurn);
});

test("queued cancellation captures immutable identity and trusted callback references", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  const entered = gate();
  const release = gate();
  const blocker = f.internal.runForegroundMutation(f.agent.id, async () => {
    entered.resolve();
    await release.promise;
  });
  await entered.promise;
  const authorize = vi.fn(async () => {});
  const assertCurrent = vi.fn();
  const substituted = vi.fn(() => {
    throw new Error("SUBSTITUTED_CALLBACK");
  });
  const expected = {
    clientMessageId: "schedule:run-1",
    turnId: f.turn(),
    assertAdmissionCurrent: authorize,
    assertCurrent,
  };
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, expected);
  expected.clientMessageId = "newer-request";
  expected.turnId = "newer-turn";
  expected.assertAdmissionCurrent = vi.fn(async () => {
    substituted();
  });
  expected.assertCurrent = substituted;
  release.resolve();
  await blocker;
  await expect(cancel).resolves.toEqual({ status: "settled" });
  expect(authorize).toHaveBeenCalledOnce();
  expect(assertCurrent).toHaveBeenCalled();
  expect(substituted).not.toHaveBeenCalled();
  expect(f.interrupt).toHaveBeenCalledOnce();
});

test("revocation during interrupt acknowledgment cannot clear permissions or finish the team", async () => {
  const f = await fixture();
  await f.start("schedule:run-1", "multitask");
  await f.requestPermission();
  const originalTurn = f.turn();
  const originalTeam = multitaskRequestId(f.manager, f.agent.id);
  expect(originalTeam).toBe(f.internal.runs.getPendingRun(f.agent.id)?.token);
  const entered = gate();
  const release = gate();
  f.interrupt.mockImplementation(async () => {
    entered.resolve();
    await release.promise;
  });
  let allowed = true;
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
    turnId: originalTurn,
    assertAdmissionCurrent: async () => {},
    assertCurrent: () => {
      if (!allowed) throw new Error("CALLER_REVOKED");
    },
  });
  const denied = expect(cancel).rejects.toThrow("CALLER_REVOKED");
  await entered.promise;
  allowed = false;
  release.resolve();
  await denied;
  expect(f.interrupt).toHaveBeenCalledOnce();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(multitaskRequestId(f.manager, f.agent.id)).toBe(originalTeam);
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(originalTurn);
  expect(f.manager.getAgent(f.agent.id)?.pendingPermissions.has("new-permission")).toBe(true);
  expect(f.respondToPermission).not.toHaveBeenCalled();
  expect(f.observed.filter((event) => event.type === "turn_canceled")).toEqual([]);
});

test("revocation while awaiting settlement blocks forced cancellation and permission cleanup", async () => {
  const f = await fixture();
  await f.start("schedule:run-1");
  await f.requestPermission();
  const originalTurn = f.turn();
  f.interrupt.mockImplementation(async () => {});
  // The run never settles, so only the settlement timeout ends the wait. Advance it instead of
  // sleeping through the real interrupt timeout (it is as long as the test's own time limit).
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const waiting = gate();
  let checks = 0;
  let allowed = true;
  const cancel = f.manager.cancelAgentRunIfCurrent(f.agent.id, {
    clientMessageId: "schedule:run-1",
    turnId: originalTurn,
    assertAdmissionCurrent: async () => {},
    assertCurrent: () => {
      if (!allowed) throw new Error("CALLER_REVOKED");
      if (++checks === 2) waiting.resolve();
    },
  });
  const denied = expect(cancel).rejects.toThrow("CALLER_REVOKED");
  await waiting.promise;
  allowed = false;
  await vi.advanceTimersByTimeAsync(120_000);
  await denied;
  expect(f.interrupt).toHaveBeenCalledOnce();
  expect(f.abortValidation).not.toHaveBeenCalled();
  expect(f.manager.getAgent(f.agent.id)?.activeForegroundTurnId).toBe(originalTurn);
  expect(f.manager.getAgent(f.agent.id)?.pendingPermissions.has("new-permission")).toBe(true);
  expect(f.respondToPermission).not.toHaveBeenCalled();
  expect(f.observed.filter((event) => event.type === "turn_canceled")).toEqual([]);
});

test("Bot runtime admission denies a provider start and preserves canonical failure", async () => {
  const f = await fixture();
  const startTurn = vi.spyOn(f.session, "startTurn");
  f.manager.setBotTurnAdmission({
    prepare: async () => {
      throw new Error("BOT_RUNTIME_PAUSED");
    },
    assertRunning: async () => {},
  });
  await expect(f.start("bot-paused")).rejects.toThrow("BOT_RUNTIME_PAUSED");
  expect(startTurn).not.toHaveBeenCalled();
  expect(f.manager.getBotRunIdentity(f.agent.id)).toBeNull();
});

test("Bot preparation receives exact run lifetime and its returned prompt reaches the provider", async () => {
  const f = await fixture();
  const startTurn = vi.spyOn(f.session, "startTurn");
  let settled = false;
  const prepare = vi.fn(
    async (
      _id: string,
      _token: string,
      prompt: AgentPromptInput,
      lifetime: Promise<void>,
      isCurrent: () => boolean,
    ) => {
      expect(isCurrent()).toBe(true);
      void lifetime.then(() => {
        settled = true;
        return undefined;
      });
      return `${prompt}\nReviewed source context`;
    },
  );
  f.manager.setBotTurnAdmission({ prepare, assertRunning: async () => {} });
  await f.start("bot-context");
  expect(startTurn.mock.calls[0]?.[0]).toContain("Reviewed source context");
  expect(f.manager.getBotRunIdentity(f.agent.id)?.runToken).toBe(prepare.mock.calls[0]?.[1]);
  expect(settled).toBe(false);
  await f.complete();
  await vi.waitFor(() => expect(settled).toBe(true));
});

test("Bot preparation cannot start after its exact pending run has been displaced", async () => {
  const f = await fixture();
  const entered = gate();
  const release = gate();
  const startTurn = vi.spyOn(f.session, "startTurn");
  f.manager.setBotTurnAdmission({
    prepare: async (_id, _token, prompt) => {
      entered.resolve();
      await release.promise;
      return prompt;
    },
    assertRunning: async () => {},
  });
  const start = f.start("bot-pending");
  const denied = expect(start).rejects.toThrow("BOT_RUNTIME_CANCELLED");
  await entered.promise;
  f.internal.runs.clearAgentRun(f.agent.id);
  release.resolve();
  await denied;
  expect(startTurn).not.toHaveBeenCalled();
});

test("Bot pause checks every steer before provider dispatch", async () => {
  const f = await fixture();
  await f.start("bot-original");
  const steer = vi.spyOn(f.session, "steerActiveTurn");
  f.manager.setBotTurnAdmission({
    prepare: async (_id, _token, prompt) => prompt,
    assertRunning: async () => {
      throw new Error("BOT_RUNTIME_PAUSED");
    },
  });
  await expect(f.manager.steerAgentRun(f.agent.id, "Continue")).rejects.toThrow(
    "BOT_RUNTIME_PAUSED",
  );
  expect(steer).not.toHaveBeenCalled();
  await expect(f.manager.tryRunOutOfBand(f.agent.id, "/goal resume")).rejects.toThrow(
    "BOT_RUNTIME_PAUSED",
  );
});

test("a delayed Bot token cancellation cannot interrupt a replacement run", async () => {
  const f = await fixture();
  await f.start("bot-old");
  const old = f.manager.getBotRunIdentity(f.agent.id)!;
  await f.complete();
  await f.start("bot-new");
  expect(await f.manager.cancelBotRunIfCurrent(f.agent.id, old.runToken)).toEqual({
    status: "not_current",
  });
  expect(f.interrupt).not.toHaveBeenCalled();
  const current = f.manager.getBotRunIdentity(f.agent.id)!;
  expect(await f.manager.cancelBotRunIfCurrent(f.agent.id, current.runToken)).toEqual({
    status: "settled",
  });
  expect(f.interrupt).toHaveBeenCalledOnce();
});
