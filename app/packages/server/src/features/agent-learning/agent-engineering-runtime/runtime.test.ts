import { describe, expect, it, vi } from "vitest";
import type {
  ManagedAgent,
  AgentManagerEvent,
  AgentTimelineFetchResult,
} from "../../../server/agent/agent-manager.js";
import type { AgentSession } from "../../../server/agent/agent-sdk-types.js";
import type { RunEvidenceSource } from "../../verification/run-evidence/index.js";
import {
  createAgentEngineeringRuntime,
  createEngineeringObservedSource,
  type EngineeringRuntimePorts,
} from "./index.js";
import type { FileObserverCallback } from "../../../server/file-observer/index.js";

const at = "2026-10-24T12:00:00Z";
function fixture() {
  const capabilities = {
    supportsStreaming: true,
    supportsSessionPersistence: true,
    supportsDynamicModes: false,
    supportsMcpServers: true,
    supportsReasoningStream: true,
    supportsToolInvocations: true,
  };
  const session: AgentSession = {
    id: "native-session",
    provider: "codex",
    capabilities,
    run: vi.fn(async () => ({ sessionId: "native-session", finalText: "", timeline: [] })),
    startTurn: vi.fn(async () => ({ turnId: "turn1" })),
    subscribe: vi.fn(() => () => {}),
    async *streamHistory() {},
    getRuntimeInfo: vi.fn(async () => ({ provider: "codex", sessionId: "native-session" })),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: "native-session" }),
    interrupt: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
  let state: ManagedAgent = {
    id: "agent",
    provider: "codex",
    cwd: process.cwd(),
    workspaceId: "workspace",
    capabilities,
    config: { provider: "codex", cwd: process.cwd(), model: "actual-model" },
    runtimeInfo: {
      provider: "codex",
      sessionId: "native-session",
      model: "actual-model",
      extra: {
        "amble.runtimeInspection": {
          version: 1,
          sessionId: "native-session",
          observedAt: at,
          engineVersion: "0.159.2",
          instructions: { status: "unknown", sources: [] },
          configuredTools: ["project-tools"],
          tools: [],
        },
      },
    },
    session,
    lifecycle: "running",
    activeForegroundTurnId: "turn1",
    activeTurnId: "turn1",
    activeTurnStartedAt: new Date(at),
    createdAt: new Date(at),
    updatedAt: new Date(at),
    availableModes: [],
    currentModeId: null,
    pendingPermissions: new Map(),
    bufferedPermissionResolutions: new Map(),
    inFlightPermissionResponses: new Set(),
    pendingTurnClaim: null,
    persistence: { provider: "codex", sessionId: "native-session" },
    historyPrimed: true,
    lastUserMessageAt: new Date(at),
    attention: { requiresAttention: false },
    foregroundTurnWaiters: new Set(),
    finalizedForegroundTurnIds: new Set(),
    unsubscribeSession: null,
    labels: {},
  };
  let foreground: { clientMessageId: string; turnId: string | null } | null = {
    clientMessageId: "request1",
    turnId: "turn1",
  };
  let native: { runToken: string; turnId: string | null } | null = {
    runToken: "native-run1",
    turnId: "turn1",
  };
  let current = true,
    allowed = true,
    knownSource = true;
  let source: RunEvidenceSource = { revision: "source1", policyRevision: "policy1" };
  const page: AgentTimelineFetchResult = {
    epoch: "epoch",
    direction: "tail",
    reset: false,
    staleCursor: false,
    gap: false,
    window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
    hasOlder: false,
    hasNewer: false,
    startSeq: 1,
    endSeq: 1,
    rows: [
      {
        seq: 1,
        seqStart: 1,
        seqEnd: 1,
        sourceSeqRanges: [{ startSeq: 1, endSeq: 1 }],
        collapsed: [],
        timestamp: at,
        turnId: "turn1",
        item: { type: "user_message", text: "Fix the actual project", clientMessageId: "request1" },
      },
    ],
  };
  const listeners = new Set<(event: AgentManagerEvent) => void>();
  const budget = {
    limits: { runningSeconds: null, reportedCostUsd: null },
    runId: "native-run1",
    startedAt: at,
    endedAt: null,
    reportedAt: at,
    accounting: "managed_request_deltas" as const,
    reportedCostUsd: 0.25,
    inputTokens: 40,
    outputTokens: 8,
    missingCoverage: true,
    costStopSupported: true,
    stop: "off" as const,
    reason: null,
  };
  const ports: EngineeringRuntimePorts = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    root: process.cwd(),
    current: () => current,
    authorize: vi.fn(async () => allowed),
    source: vi.fn(async () => ({ ...source })),
    sourceCurrent: (expected) =>
      current &&
      expected.revision === source.revision &&
      expected.policyRevision === source.policyRevision,
    observedSource: () => (knownSource ? { ...source } : null),
    sourceAtRun: () => (knownSource ? { revision: "source1", policyRevision: "policy1" } : null),
    sourceAtEvent: () => (knownSource ? { revision: "source1", policyRevision: "policy1" } : null),
    manager: {
      getAgent: vi.fn(() => ({ ...state })),
      getCurrentForegroundRun: vi.fn(() => foreground),
      getBotRunIdentity: vi.fn(() => native),
      getTaskBudget: vi.fn(() => ({ ...budget })),
      fetchTimeline: vi.fn(() => structuredClone(page)),
      subscribe: vi.fn((listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      }),
    },
  };
  const runtime = createAgentEngineeringRuntime(ports);
  const emit = (event: AgentManagerEvent) => {
    for (const listener of listeners) listener(event);
  };
  const failure = (id: number, turnId = "turn1") =>
    emit({
      type: "agent_stream",
      agentId: "agent",
      epoch: "epoch",
      seq: id + 1,
      timestamp: at,
      event: {
        type: "timeline",
        provider: "codex",
        turnId,
        item: {
          type: "tool_call",
          callId: `call${id}`,
          name: "exec_command",
          status: "completed",
          error: null,
          detail: {
            type: "shell",
            command: "project check",
            exitCode: 1,
            output: "same actual failure",
          },
        },
      },
    });
  return {
    ports,
    runtime,
    page,
    session,
    budget,
    emit,
    failure,
    listeners,
    state: () => state,
    updateState: (next: ManagedAgent) => {
      state = next;
    },
    revoke: () => {
      current = false;
    },
    deny: () => {
      allowed = false;
    },
    unknownSource: () => {
      knownSource = false;
    },
    changeSource: () => {
      source = { ...source, revision: "source2" };
    },
    setForeground: (next: typeof foreground) => {
      foreground = next;
    },
    setNative: (next: typeof native) => {
      native = next;
    },
  };
}
describe("actual runtime owner projections", () => {
  it("keeps host-only run lookup exact and does not expose its native token in wire projections", async () => {
    const f = fixture(),
      binding = vi.fn(f.ports.sourceAtRun!);
    f.ports.sourceAtRun = binding;
    expect(await f.runtime.readRun("unrelated-run")).toBeNull();
    const read = await f.runtime.readRun("request1");
    expect(read).toMatchObject({
      nativeRunToken: "native-run1",
      nativeTurnId: "turn1",
      taskCategory: null,
      elapsedMs: null,
    });
    expect(binding).toHaveBeenCalledWith("request1", {
      nativeRunToken: "native-run1",
      nativeTurnId: "turn1",
      clientMessageId: "request1",
    });
    expect(JSON.stringify(await f.runtime.execute({ action: "run.inspect" }))).not.toContain(
      "native-run1",
    );
    f.setForeground(null);
    f.setNative(null);
    f.updateState({
      ...f.state(),
      lifecycle: "idle",
      activeTurnId: null,
      activeForegroundTurnId: null,
    });
    expect(await f.runtime.readRun("request1")).toBeNull();
    f.runtime.dispose();
  });
  it("does not relabel a live turn's current source as an admission or cached tool-history receipt", async () => {
    const f = fixture();
    f.ports.sourceAtRun = undefined;
    f.ports.sourceAtEvent = undefined;
    f.updateState({
      ...f.state(),
      runtimeInfo: {
        ...f.state().runtimeInfo!,
        extra: {
          ...f.state().runtimeInfo!.extra,
          "amble.runtimeInspection": {
            version: 1,
            sessionId: "native-session",
            observedAt: at,
            engineVersion: "0.159.2",
            instructions: { status: "unknown", sources: [] },
            configuredTools: [],
            tools: [{ name: "exec_command", outcome: "succeeded", observedAt: at }],
          },
        },
      },
    });
    await f.runtime.execute({ action: "run.inspect" });
    f.emit({
      type: "agent_stream",
      agentId: "agent",
      event: { type: "turn_started", provider: "codex", turnId: "turn1" },
    });
    const run = await f.runtime.execute({ action: "run.inspect" });
    if (run.action !== "run.inspect") throw new Error("Expected run");
    expect(run.record?.run?.source).toEqual({ revision: null, policyRevision: null });
    const provider = await f.runtime.execute({ action: "provider.inspect" });
    if (provider.action !== "provider.inspect") throw new Error("Expected provider");
    expect(provider.report?.capabilities.find((row) => row.capability === "tools")?.observed).toBe(
      "unknown",
    );
    f.runtime.dispose();
  });
  it("binds canonical request, native run, task accounting and real runtime version without waking a provider", async () => {
    const f = fixture();
    expect(f.ports.manager.subscribe).not.toHaveBeenCalled();
    const result = await f.runtime.execute({ action: "run.inspect" });
    expect(result.action).toBe("run.inspect");
    if (result.action !== "run.inspect") return;
    expect(result.record?.run).toMatchObject({
      requestId: "request1",
      request: "Fix the actual project",
      settlement: "running",
      source: { revision: "source1" },
      producer: { sessionId: "native-session", model: "actual-model" },
    });
    expect(result.record?.usage).toMatchObject({
      reportedCostUsd: 0.25,
      inputTokens: 40,
      missingCoverage: true,
    });
    expect(result.record?.coverage).toMatchObject({
      checks: "missing",
      review: "missing",
      usage: "unknown",
    });
    const provider = await f.runtime.execute({ action: "provider.inspect" });
    expect(provider.action === "provider.inspect" && provider.report?.runtime).toMatchObject({
      version: "0.159.2",
      sessionId: "native-session",
    });
    expect(f.session.getRuntimeInfo).not.toHaveBeenCalled();
    expect(f.session.startTurn).not.toHaveBeenCalled();
    expect(f.session.run).not.toHaveBeenCalled();
    await f.runtime.assertResponseCurrent(result);
    expect(await f.runtime.responseCurrent(result)).toBe(true);
    expect(f.ports.manager.fetchTimeline).toHaveBeenCalledWith("agent", {
      direction: "tail",
      limit: 64,
    });
    f.runtime.dispose();
  });
  it("keeps historical completion, unbound source and unmatched accounting unknown", async () => {
    const f = fixture();
    f.setForeground(null);
    f.setNative(null);
    f.unknownSource();
    f.updateState({
      ...f.state(),
      lifecycle: "idle",
      activeTurnId: null,
      activeForegroundTurnId: null,
      activeTurnStartedAt: null,
    });
    const result = await f.runtime.execute({ action: "run.inspect" });
    if (result.action !== "run.inspect") return;
    expect(result.record?.run).toMatchObject({
      settlement: "unknown",
      startedAt: null,
      endedAt: null,
      source: { revision: null, policyRevision: null },
    });
    expect(result.record?.usage).toBeNull();
    expect(result.record?.coverage.run).toBe("unknown");
    f.runtime.dispose();
  });
  it("uses only exactly bound existing check/reviewer receipts", async () => {
    const f = fixture();
    f.ports.checks = async (scope) => [
      {
        scope,
        source: { revision: "source1", policyRevision: "policy1" },
        receiptId: "actual-check",
        producer: { agentId: "agent", provider: "codex", model: null, sessionId: "native-session" },
        kind: "test",
        label: "Actual declared check",
        status: "failed",
        structured: true,
        observedAt: at,
        freshness: "current",
      },
    ];
    f.ports.reviews = async (scope) => [
      {
        scope,
        source: { revision: "source1", policyRevision: "policy1" },
        receiptId: "actual-review",
        reviewer: {
          agentId: "reviewer",
          provider: "claude",
          model: null,
          sessionId: "review-session",
        },
        outcome: "findings",
        independence: "qualified",
        observedAt: at,
        freshness: "current",
      },
    ];
    const result = await f.runtime.execute({ action: "run.inspect" });
    if (result.action !== "run.inspect") return;
    expect(result.record?.checks[0]?.receiptId).toBe("actual-check");
    expect(result.record?.reviews[0]?.receiptId).toBe("actual-review");
    expect(result.record?.blockers.map((item) => item.code)).toContain("RUN_EVIDENCE_CHECK_FAILED");
    f.runtime.dispose();
  });
  it("does not substitute a recipe version for missing or wrong-session runtime evidence", async () => {
    const f = fixture();
    f.updateState({
      ...f.state(),
      runtimeInfo: {
        provider: "codex",
        sessionId: "native-session",
        extra: {
          "amble.runtimeInspection": {
            version: 1,
            sessionId: "other-session",
            engineVersion: "9.9.9",
          },
        },
      },
    });
    const result = await f.runtime.execute({ action: "provider.inspect" });
    if (result.action !== "provider.inspect") return;
    expect(result.report?.runtime?.version).toBeNull();
    expect(result.report?.capabilities.every((item) => !item.diagnosticAvailable)).toBe(true);
    f.runtime.dispose();
  });
  it("validates instruction transport diagnostics without exposing arbitrary provider text", async () => {
    const f = fixture();
    f.updateState({
      ...f.state(),
      runtimeInfo: {
        ...f.state().runtimeInfo!,
        extra: {
          ...f.state().runtimeInfo!.extra,
          "amble.instructionDelivery": {
            version: 1,
            channel: "native-custom-instruction-directory",
            status: "configured",
            scope: "session",
            nativeConsumption: "unverified",
            sameTurnCompaction: "unverified",
            diagnostic: "secret endpoint",
          },
        },
      },
    });
    const result = await f.runtime.execute({ action: "provider.inspect" });
    expect(JSON.stringify(result)).not.toContain("secret endpoint");
    if (result.action !== "provider.inspect") return;
    expect(
      result.report?.capabilities.find((item) => item.capability === "instructions")?.configured,
    ).toBe("unknown");
    f.runtime.dispose();
  });
});
describe("native event progress and explicit diagnostics", () => {
  it("uses only live explicitly observed source and rejects source-event ABA responses", async () => {
    const f = fixture();
    let callback: FileObserverCallback | null = null;
    const unsubscribe = vi.fn(async () => {}),
      read = vi.fn(async () => ({ revision: "source1", policyRevision: "policy1" }));
    const source = createEngineeringObservedSource(
      {
        root: f.ports.root,
        current: () => true,
        authorize: async () => true,
        writeCurrent: () => false,
      },
      {
        subscribe: async (_root, changed) => {
          callback = changed;
          return { unsubscribe, updateIgnore: async () => {} };
        },
      },
      read,
    );
    f.ports.source = source.read;
    f.ports.refreshSource = source.refresh;
    f.ports.observedSource = source.observed;
    f.ports.sourceCurrent = source.current;
    f.ports.sourceGeneration = source.generation;
    f.ports.sourceAtEvent = undefined;
    const initial = await f.runtime.execute({ action: "progress.inspect" });
    f.failure(1);
    f.failure(2);
    f.failure(3);
    const observed = await f.runtime.execute({ action: "progress.inspect" });
    if (observed.action !== "progress.inspect") throw new Error("Expected progress");
    expect(observed.snapshot?.advisories).toHaveLength(1);
    const reads = read.mock.calls.length;
    const change = callback as FileObserverCallback | null;
    change?.(null, [{ path: ".amble/review-presets.json", type: "update" }]);
    expect(read).toHaveBeenCalledTimes(reads);
    expect(source.observed()).toBeNull();
    expect(await f.runtime.responseCurrent(observed)).toBe(false);
    f.failure(4);
    f.failure(5);
    f.failure(6);
    const refreshed = await f.runtime.execute({ action: "progress.inspect" });
    if (refreshed.action !== "progress.inspect") throw new Error("Expected progress");
    expect(refreshed.snapshot?.advisories.every((warning) => warning.state !== "active")).toBe(
      true,
    );
    expect(await f.runtime.responseCurrent(initial)).toBe(false);
    await expect(f.runtime.assertResponseCurrent(observed)).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_CHANGED",
    );
    f.runtime.dispose();
    source.dispose();
    await source.settled();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
  it("observes completed nonzero shell rows and deduplicates actual native call IDs", async () => {
    const f = fixture();
    await f.runtime.execute({ action: "progress.inspect" });
    f.failure(1);
    f.failure(2);
    f.failure(3);
    f.failure(3);
    const result = await f.runtime.execute({ action: "progress.inspect" });
    if (result.action !== "progress.inspect") return;
    expect(result.snapshot?.advisories).toHaveLength(1);
    expect(result.snapshot?.advisories[0]).toMatchObject({
      attempts: 3,
      failureCode: "COMMAND_EXIT_NONZERO",
    });
    expect(JSON.stringify(result)).not.toContain("same actual failure");
    f.runtime.dispose();
    expect(f.listeners.size).toBe(0);
  });
  it("keeps goal continuation history within its authoritative generation and drops replaced intent", async () => {
    const f = fixture();
    f.updateState({
      ...f.state(),
      managedGoal: {
        id: "goal1",
        revision: 0,
        workflowMode: "agent",
        workflowNeedsUserTurn: false,
        goal: { objective: "Original task", status: "active", tokenBudget: null },
      },
    });
    await f.runtime.execute({ action: "progress.inspect" });
    f.failure(1);
    f.failure(2);
    f.updateState({ ...f.state(), activeTurnId: "turn2", activeForegroundTurnId: "turn2" });
    f.setForeground({ clientMessageId: "continuation2", turnId: "turn2" });
    f.setNative({ runToken: "native-run2", turnId: "turn2" });
    f.emit({
      type: "agent_stream",
      agentId: "agent",
      event: { type: "turn_started", provider: "codex", turnId: "turn2" },
    });
    f.failure(3, "turn2");
    const continued = await f.runtime.execute({ action: "progress.inspect" });
    if (continued.action !== "progress.inspect") return;
    expect(continued.snapshot?.scope.runId).toBe("goal:goal1");
    expect(continued.snapshot?.advisories).toHaveLength(1);
    f.updateState({ ...f.state(), managedGoal: { ...f.state().managedGoal!, id: "goal2" } });
    const replaced = await f.runtime.execute({ action: "progress.inspect" });
    if (replaced.action !== "progress.inspect") return;
    expect(replaced.snapshot?.scope.runId).toBe("goal:goal2");
    expect(replaced.snapshot?.advisories).toHaveLength(0);
    f.runtime.dispose();
  });
  it("does not bind today's source to historical page rows", async () => {
    const f = fixture();
    f.ports.sourceAtEvent = undefined;
    for (let i = 0; i < 3; i++)
      f.page.rows.push({
        seq: i + 2,
        seqStart: i + 2,
        seqEnd: i + 2,
        sourceSeqRanges: [],
        collapsed: [],
        timestamp: at,
        turnId: "turn1",
        item: {
          type: "tool_call",
          callId: `historical${i}`,
          name: "exec_command",
          status: "completed",
          error: null,
          detail: { type: "shell", command: "check", exitCode: 1, output: "same error" },
        },
      });
    const result = await f.runtime.execute({ action: "progress.inspect" });
    if (result.action !== "progress.inspect") return;
    expect(result.snapshot?.coverage).toBe("unknown");
    expect(result.snapshot?.advisories).toHaveLength(0);
    f.runtime.dispose();
  });
  it("delegates explicit installed diagnostics only and never infers instruction consumption", async () => {
    const f = fixture();
    const read = vi.fn<NonNullable<EngineeringRuntimePorts["diagnostic"]>["read"]>(
      async (scope, capability, runtime, check) => {
        check();
        return {
          evidence: [
            {
              scope,
              capability,
              runtime,
              source: { revision: "source1", policyRevision: "policy1" },
              stage: "observed",
              status: "supported",
              referenceId: "actual-native-read",
              observedAt: at,
              origin: "installed-diagnostic",
              diagnostic: null,
            },
          ],
          current: () => true,
        };
      },
    );
    f.ports.diagnostic = {
      capabilities: () => ({ capabilities: ["tools"], current: () => true }),
      read,
    };
    const inspect = await f.runtime.execute({ action: "provider.inspect" });
    if (inspect.action !== "provider.inspect" || !inspect.report?.runtime)
      throw new Error("expected runtime");
    expect(read).not.toHaveBeenCalled();
    const result = await f.runtime.execute({
      action: "provider.diagnose",
      capability: "tools",
      expected: inspect.report.runtime,
    });
    if (result.action !== "provider.diagnose") return;
    expect(result.report?.capabilities.find((item) => item.capability === "tools")?.observed).toBe(
      "supported",
    );
    expect(
      result.report?.capabilities.find((item) => item.capability === "instruction-consumption")
        ?.observed,
    ).toBe("unknown");
    expect(read).toHaveBeenCalledOnce();
    f.runtime.dispose();
  });
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function installedDiagnostic(f: ReturnType<typeof fixture>) {
  let selected: object | null = {},
    nativeReportCurrent = true;
  const read = vi.fn<NonNullable<EngineeringRuntimePorts["diagnostic"]>["read"]>(
    async (scope, capability, runtime, check) => {
      const original = selected;
      check();
      return {
        evidence: [
          {
            scope,
            capability,
            runtime,
            source: { revision: "source1", policyRevision: "policy1" },
            stage: "delivered",
            status: "supported",
            referenceId: "original-native-connection",
            observedAt: at,
            origin: "installed-diagnostic",
            diagnostic: "PROVIDER_CONFORMANCE_NATIVE_CONNECTION_ONLY",
          },
        ],
        current: () => selected === original && nativeReportCurrent,
      };
    },
  );
  f.ports.diagnostic = {
    capabilities: () => {
      const original = selected;
      return { capabilities: original ? ["tools"] : [], current: () => selected === original };
    },
    read,
  };
  return {
    read,
    replaceSelection: () => {
      selected = {};
    },
    clearSelection: () => {
      selected = null;
    },
    retireNativeReport: () => {
      nativeReportCurrent = false;
    },
  };
}
describe("exact installed diagnostic egress proofs", () => {
  it("rejects the original native report retired during the deferred final source read", async () => {
    const f = fixture(),
      diagnostic = installedDiagnostic(f);
    const inspected = await f.runtime.execute({ action: "provider.inspect" });
    if (inspected.action !== "provider.inspect" || !inspected.report?.runtime)
      throw new Error("Expected runtime");
    const entered = deferred(),
      release = deferred();
    let waiting = true;
    f.ports.source = async () => {
      if (diagnostic.read.mock.calls.length && waiting) {
        waiting = false;
        entered.resolve();
        await release.promise;
      }
      return { revision: "source1", policyRevision: "policy1" };
    };
    const result = f.runtime.execute({
      action: "provider.diagnose",
      capability: "tools",
      expected: inspected.report.runtime,
    });
    const denied = expect(result).rejects.toThrow("PROVIDER_CONFORMANCE_ACCESS_CHANGED");
    await entered.promise;
    diagnostic.retireNativeReport();
    release.resolve();
    await denied;
    expect(diagnostic.read).toHaveBeenCalledOnce();
    f.runtime.dispose();
  });
  it("retains the original connection proof after async reply admission until synchronous delivery", async () => {
    const f = fixture(),
      diagnostic = installedDiagnostic(f);
    const inspected = await f.runtime.execute({ action: "provider.inspect" });
    if (inspected.action !== "provider.inspect" || !inspected.report?.runtime)
      throw new Error("Expected runtime");
    const result = await f.runtime.execute({
      action: "provider.diagnose",
      capability: "tools",
      expected: inspected.report.runtime,
    });
    await f.runtime.assertResponseCurrent(result);
    expect(await f.runtime.responseCurrent(result)).toBe(true);
    diagnostic.retireNativeReport();
    expect(await f.runtime.responseCurrent(result)).toBe(false);
    await expect(f.runtime.assertResponseCurrent(result)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_ACCESS_CHANGED",
    );
    f.runtime.dispose();
  });
  it("invalidates advertised diagnostics when the original registry selection changes during deferred authorization", async () => {
    const f = fixture(),
      diagnostic = installedDiagnostic(f);
    const inspected = await f.runtime.execute({ action: "provider.inspect" });
    if (inspected.action !== "provider.inspect") throw new Error("Expected provider");
    expect(
      inspected.report?.capabilities.find((row) => row.capability === "tools")?.diagnosticAvailable,
    ).toBe(true);
    const entered = deferred(),
      release = deferred();
    let waiting = true;
    f.ports.authorize = async () => {
      if (waiting) {
        waiting = false;
        entered.resolve();
        await release.promise;
      }
      return true;
    };
    const reply = f.runtime.assertResponseCurrent(inspected);
    const denied = expect(reply).rejects.toThrow("PROVIDER_CONFORMANCE_ACCESS_CHANGED");
    await entered.promise;
    diagnostic.replaceSelection();
    expect(await f.runtime.responseCurrent(inspected)).toBe(false);
    release.resolve();
    await denied;
    expect(diagnostic.read).not.toHaveBeenCalled();
    const fresh = await f.runtime.execute({ action: "provider.inspect" });
    expect(await f.runtime.responseCurrent(fresh)).toBe(true);
    f.runtime.dispose();
  });
  it("does not borrow a newly selected connection for a previous no-selection report", async () => {
    const f = fixture(),
      diagnostic = installedDiagnostic(f);
    diagnostic.clearSelection();
    const inspected = await f.runtime.execute({ action: "provider.inspect" });
    if (inspected.action !== "provider.inspect") throw new Error("Expected provider");
    expect(inspected.report?.capabilities.every((row) => !row.diagnosticAvailable)).toBe(true);
    diagnostic.replaceSelection();
    expect(await f.runtime.responseCurrent(inspected)).toBe(false);
    await expect(f.runtime.assertResponseCurrent(inspected)).rejects.toThrow(
      "PROVIDER_CONFORMANCE_ACCESS_CHANGED",
    );
    f.runtime.dispose();
  });
});
describe("runtime authorization and source boundaries", () => {
  it("denies before any manager lookup or subscription", async () => {
    const f = fixture();
    f.deny();
    await expect(f.runtime.execute({ action: "run.inspect" })).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_DENIED",
    );
    expect(f.ports.manager.getAgent).not.toHaveBeenCalled();
    expect(f.ports.manager.subscribe).not.toHaveBeenCalled();
    f.runtime.dispose();
  });
  it("rejects wrong workspace/root, late new intent and revoked outgoing metadata", async () => {
    const f = fixture(),
      result = await f.runtime.execute({ action: "run.inspect" });
    f.setForeground({ clientMessageId: "new-intent", turnId: "turn2" });
    await expect(f.runtime.assertResponseCurrent(result)).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_CHANGED",
    );
    expect(await f.runtime.responseCurrent(result)).toBe(false);
    f.setForeground({ clientMessageId: "request1", turnId: "turn1" });
    f.updateState({ ...f.state(), workspaceId: "other" });
    await expect(f.runtime.execute({ action: "run.inspect" })).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_SCOPE_CHANGED",
    );
    f.revoke();
    await expect(f.runtime.assertResponseCurrent(result)).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_DENIED",
    );
    f.runtime.dispose();
  });
  it("invalidates source changes and cloned/disposed responses", async () => {
    const f = fixture(),
      result = await f.runtime.execute({ action: "progress.inspect" });
    f.changeSource();
    expect(await f.runtime.responseCurrent(result)).toBe(false);
    await expect(f.runtime.assertResponseCurrent(result)).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_CHANGED",
    );
    await expect(f.runtime.assertResponseCurrent(structuredClone(result))).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_UNBOUND_RESULT",
    );
    f.runtime.dispose();
    expect(await f.runtime.responseCurrent(result)).toBe(false);
  });
  it("does not accept a late failed/canceled foreground result as the next request's settlement", async () => {
    const f = fixture();
    await f.runtime.execute({ action: "progress.inspect" });
    f.setForeground({ clientMessageId: "request2", turnId: "turn2" });
    f.setNative({ runToken: "native-run2", turnId: "turn2" });
    f.updateState({
      ...f.state(),
      activeTurnId: "turn2",
      activeForegroundTurnId: "turn2",
      lastUserMessageAt: new Date("2026-10-24T12:01:00Z"),
    });
    f.page.rows.push({
      seq: 2,
      seqStart: 2,
      seqEnd: 2,
      sourceSeqRanges: [],
      collapsed: [],
      timestamp: "2026-10-24T12:01:00Z",
      turnId: "turn2",
      item: { type: "user_message", clientMessageId: "request2", text: "New actual task" },
    });
    f.emit({
      type: "agent_stream",
      agentId: "agent",
      event: {
        type: "turn_canceled",
        provider: "codex",
        turnId: "turn1",
        reason: "late old cancellation",
      },
    });
    const result = await f.runtime.execute({ action: "run.inspect" });
    if (result.action !== "run.inspect") return;
    expect(result.record?.scope.runId).toBe("request2");
    expect(result.record?.run).toMatchObject({
      requestId: "request2",
      settlement: "running",
      endedAt: null,
    });
    f.runtime.dispose();
  });
  it("invalidates timeline replacement and avoids per-delta timeline reads", async () => {
    const f = fixture();
    const earlier = await f.runtime.execute({ action: "progress.inspect" });
    const reads = vi.mocked(f.ports.manager.fetchTimeline).mock.calls.length;
    for (let i = 0; i < 20; i++)
      f.emit({
        type: "agent_stream",
        agentId: "agent",
        event: {
          type: "timeline",
          provider: "codex",
          turnId: "turn1",
          item: { type: "assistant_message", text: "delta" },
        },
      });
    expect(f.ports.manager.fetchTimeline).toHaveBeenCalledTimes(reads);
    f.failure(1);
    f.failure(2);
    f.failure(3);
    f.emit({ type: "timeline_replacement", agentId: "agent", epoch: "new-epoch" });
    expect(await f.runtime.responseCurrent(earlier)).toBe(false);
    await expect(f.runtime.assertResponseCurrent(earlier)).rejects.toThrow(
      "AGENT_ENGINEERING_RUNTIME_CHANGED",
    );
    f.ports.sourceAtEvent = undefined;
    const result = await f.runtime.execute({ action: "progress.inspect" });
    if (result.action !== "progress.inspect") return;
    expect(result.snapshot?.advisories).toHaveLength(0);
    f.runtime.dispose();
  });
});
