import path from "node:path";
import { createHmac, randomBytes } from "node:crypto";
import type { AgentManagerEvent, ManagedAgent } from "../../../server/agent/agent-manager.js";
import {
  createRunEvidenceService,
  sameRunScope,
  sameEvidenceSource,
  type RunEvidenceScope,
  type RunEvidenceSource,
  type RunFacts,
  type RunUsageFacts,
} from "../../verification/run-evidence/index.js";
import {
  createProviderConformanceService,
  instructionTransportEvidence,
  type ProviderRuntimeBinding,
  type ProviderCapabilityEvidence,
  type ProviderRuntimeIdentity,
} from "../../providers/provider-conformance/index.js";
import {
  ProgressObserver,
  createProgressToolAdapter,
} from "../../verification/progress-observer/index.js";
import {
  readInstructionDelivery,
  readNativeRuntimeInspection,
  readNativeRuntimeTarget,
  readRuntimeGoal,
} from "./projection.js";
import {
  EngineeringRuntimeError,
  type EngineeringRuntimePorts,
  type EngineeringRuntimeInput,
  type EngineeringRuntimeResult,
  type EngineeringRuntimeRunLookup,
  type NativeRuntimeTarget,
} from "./contracts.js";

const UNKNOWN_SOURCE: RunEvidenceSource = { revision: null, policyRevision: null };
interface ObservedRun {
  nativeRunToken: string | null;
  nativeTurnId: string | null;
  source: RunEvidenceSource;
  turnIds: Set<string>;
  startedAt: string | null;
  endedAt: string | null;
  terminal: "settled" | "failed" | "canceled" | null;
}
type StreamEnvelope = Extract<AgentManagerEvent, { type: "agent_stream" }>;
type NativeStream = StreamEnvelope["event"];
interface RuntimeResponseProof {
  target: NativeRuntimeTarget | null;
  source: RunEvidenceSource;
  generation: number;
  sourceGeneration: number | null;
}
const time = (value: Date | null | undefined) =>
  value && Number.isFinite(value.getTime()) ? value.toISOString() : null;
function elapsedTime(startedAt: string | null, endedAt: string | null) {
  const started = startedAt ? Date.parse(startedAt) : Number.NaN;
  const ended = endedAt ? Date.parse(endedAt) : Number.NaN;
  return Number.isFinite(started) && Number.isFinite(ended) && ended >= started
    ? ended - started
    : null;
}
function runSettlement(
  waiting: boolean,
  running: boolean,
  run: ObservedRun,
): RunFacts["settlement"] {
  if (waiting) return "waiting";
  if (running) return "running";
  return run.terminal ?? "unknown";
}
function observedStream(stream: NativeStream) {
  if (
    stream.type === "timeline" &&
    stream.item.type !== "user_message" &&
    (stream.item.type !== "tool_call" ||
      stream.item.status === "running" ||
      stream.item.status === "canceled")
  )
    return false;
  return [
    "timeline",
    "turn_started",
    "turn_completed",
    "turn_failed",
    "turn_canceled",
    "permission_requested",
    "permission_resolved",
    "usage_updated",
  ].includes(stream.type);
}
function nativeTerminal(stream: NativeStream): ObservedRun["terminal"] {
  if (stream.type === "turn_completed") return "settled";
  if (stream.type === "turn_failed") return "failed";
  if (stream.type === "turn_canceled") return "canceled";
  return null;
}
function addConfiguredEvidence(
  value: ManagedAgent,
  inspection: ReturnType<typeof readNativeRuntimeInspection>,
  scope: RunEvidenceScope,
  source: RunEvidenceSource,
  identity: ProviderRuntimeIdentity,
  evidence: ProviderCapabilityEvidence[],
) {
  const fact = (
    capability: ProviderCapabilityEvidence["capability"],
    referenceId: string,
    observedAt: string | null,
  ) =>
    evidence.push({
      scope: { ...scope },
      source: { ...source },
      runtime: { ...identity },
      capability,
      stage: "configured",
      status: "supported",
      referenceId,
      observedAt,
      origin: "runtime",
      diagnostic: null,
    });
  if (inspection?.configuredTools.length)
    fact("tools", "native-launch-tool-configuration", inspection.observedAt);
  const goal = readRuntimeGoal(value);
  if (goal.authority === "native" && goal.status !== null)
    fact("goals", "native-goal-snapshot", null);
  // Transport proves reporting only, never native consumption or same-turn compaction.
  const delivery = readInstructionDelivery(value);
  if (delivery) evidence.push(...instructionTransportEvidence(scope, source, identity, delivery));
}
/** Session-scoped read/event adapter over existing owners. No runtime construction or polling. */
export function createAgentEngineeringRuntime(ports: EngineeringRuntimePorts) {
  let disposed = false,
    unsubscribe: (() => void) | null = null;
  let latestTarget: NativeRuntimeTarget | null = null;
  let timelineGeneration = 0;
  const secret = randomBytes(32),
    toolAdapter = createProgressToolAdapter();
  const targets = new Map<string, NativeRuntimeTarget>();
  const observed = new Map<string, ObservedRun>();
  const runtimeEvidence = new Map<object, ProviderCapabilityEvidence[]>();
  const proofs = new WeakMap<EngineeringRuntimeResult, RuntimeResponseProof>();
  const guard = () => {
    if (disposed || !ports.current())
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_DENIED");
  };
  const authorize = async () => {
    guard();
    let allowed: boolean;
    try {
      allowed = await ports.authorize();
    } catch {
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_AUTHORIZATION_UNAVAILABLE");
    }
    guard();
    if (!allowed) throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_DENIED");
  };
  const agent = (): ManagedAgent => {
    guard();
    const value = ports.manager.getAgent(ports.agentId);
    if (
      !value ||
      value.id !== ports.agentId ||
      value.workspaceId !== ports.workspaceId ||
      path.resolve(value.cwd) !== path.resolve(ports.root) ||
      value.internal
    )
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_SCOPE_CHANGED");
    return value;
  };
  const readSource = async (explicit = false) => {
    await authorize();
    let source: RunEvidenceSource;
    try {
      source = {
        ...(await (explicit && ports.refreshSource ? ports.refreshSource() : ports.source())),
      };
    } catch {
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_SOURCE_UNAVAILABLE");
    }
    await authorize();
    return source;
  };
  const targetFrom = async (value: ManagedAgent) => {
    try {
      return await readNativeRuntimeTarget(ports, value);
    } catch {
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_TIMELINE_UNAVAILABLE");
    }
  };
  const matches = (target: NativeRuntimeTarget): boolean => {
    try {
      const current = agent();
      if (current.provider !== target.agent.provider || current.session !== target.agent.session)
        return false;
      const goal = readRuntimeGoal(current);
      if (target.goalId) return goal.id === target.goalId && goal.status !== "complete";
      if (goal.id && goal.status !== "complete") return false;
      const foreground = ports.manager.getCurrentForegroundRun(current.id);
      const run = ports.manager.getSongRunIdentity(current.id);
      if (foreground) return foreground.clientMessageId === target.scope.runId;
      if (run) return run.runToken === target.nativeRunToken;
      return (
        (current.lastUserMessageAt?.getTime() ?? null) === target.intentTimestamp &&
        (!current.activeTurnId || current.activeTurnId === target.agent.activeTurnId)
      );
    } catch {
      return false;
    }
  };
  const currentScope = (scope: RunEvidenceScope) => {
    const target = targets.get(scope.runId);
    return !!target && sameRunScope(target.scope, scope) && matches(target);
  };
  const sourceAtRun = (target: NativeRuntimeTarget, run?: ObservedRun) => {
    const nativeRunToken = target.nativeRunToken ?? run?.nativeRunToken;
    const nativeTurnId = target.nativeTurnId ?? (run?.terminal ? run.nativeTurnId : null);
    return (
      ports.sourceAtRun?.(
        target.scope.runId,
        nativeRunToken && nativeTurnId
          ? {
              nativeRunToken,
              nativeTurnId,
              clientMessageId: target.request?.clientMessageId ?? target.foregroundId,
            }
          : undefined,
      ) ?? null
    );
  };
  const remember = (target: NativeRuntimeTarget) => {
    if (
      latestTarget &&
      (latestTarget.agent.session !== target.agent.session ||
        latestTarget.agent.provider !== target.agent.provider)
    ) {
      timelineGeneration++;
      for (const previous of targets.values()) progress.clear(previous.scope);
      targets.clear();
      observed.clear();
      runtimeEvidence.clear();
    }
    if (!targets.has(target.scope.runId) && targets.size >= 128) {
      const oldest = targets.keys().next().value!;
      const previous = targets.get(oldest)!;
      targets.delete(oldest);
      observed.delete(oldest);
      progress.clear(previous.scope);
    }
    targets.set(target.scope.runId, target);
    let run = observed.get(target.scope.runId);
    if (!run) {
      run = {
        nativeRunToken: target.nativeRunToken,
        nativeTurnId: target.nativeTurnId,
        source: { ...(sourceAtRun(target) ?? UNKNOWN_SOURCE) },
        turnIds: new Set(),
        startedAt: target.nativeRunToken ? time(target.agent.activeTurnStartedAt) : null,
        endedAt: null,
        terminal: null,
      };
      observed.set(target.scope.runId, run);
    }
    if (target.nativeRunToken) {
      run.nativeRunToken = target.nativeRunToken;
      run.nativeTurnId = target.nativeTurnId;
    }
    if (target.agent.activeTurnId) run.turnIds.add(target.agent.activeTurnId);
    if (target.requestTurnId && !target.foregroundId) run.turnIds.add(target.requestTurnId);
    while (run.turnIds.size > 64) run.turnIds.delete(run.turnIds.values().next().value!);
    latestTarget = target;
    return run;
  };
  const progress = new ProgressObserver({ current: currentScope });
  const runBlockers = (
    target: NativeRuntimeTarget,
    run: ObservedRun,
    waiting: boolean,
    running: boolean,
  ) => {
    const blockers: RunFacts["blockers"] = [];
    if (waiting)
      blockers.push({
        code: "AGENT_ENGINEERING_PERMISSION_REQUIRED",
        message: `Waiting for permission on ${ports.computerId}.`,
      });
    if (!ports.checks)
      blockers.push({
        code: "AGENT_ENGINEERING_CHECK_RECEIPTS_UNAVAILABLE",
        message: "No existing check receipt owner is available for this run.",
      });
    if (!ports.reviews)
      blockers.push({
        code: "AGENT_ENGINEERING_REVIEW_RECEIPTS_UNAVAILABLE",
        message: "No independently bound review receipt is available for this run.",
      });
    if (!running && !run.terminal)
      blockers.push({
        code: "AGENT_ENGINEERING_COMPLETION_UNOBSERVED",
        message: "Native task completion was not observed.",
      });
    if (
      target.goalStatus &&
      ["paused", "blocked", "usageLimited", "budgetLimited"].includes(target.goalStatus)
    )
      blockers.push({
        code: "AGENT_ENGINEERING_GOAL_WAITING",
        message: `The existing goal owner reports ${target.goalStatus}.`,
      });
    return blockers;
  };
  const runEvidence = createRunEvidenceService({
    current: currentScope,
    authorize: async (scope) => {
      await authorize();
      return currentScope(scope);
    },
    source: () => readSource(),
    async run(scope): Promise<RunFacts | null> {
      const target = targets.get(scope.runId);
      if (!target || !target.request || !target.requestId) return null;
      const latest = agent(),
        run = observed.get(scope.runId)!;
      const goal = readRuntimeGoal(latest);
      const waiting = latest.pendingPermissions.size > 0;
      const running =
        latest.lifecycle === "running" &&
        (latest.activeTurnId !== null || !!ports.manager.getSongRunIdentity(latest.id));
      return {
        scope,
        source: { ...(sourceAtRun(target, run) ?? run.source) },
        requestId: target.requestId,
        request: target.request.text.slice(0, 4000),
        producer: {
          agentId: latest.id,
          provider: latest.provider,
          model: latest.runtimeInfo?.model ?? null,
          sessionId: latest.runtimeInfo?.sessionId ?? null,
        },
        contextPlanId: ports.contextPlanId?.(scope) ?? null,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        settlement: runSettlement(waiting, running, run),
        goal: { id: goal.id, authority: goal.authority, status: goal.status },
        blockers: runBlockers(target, run, waiting, running),
      };
    },
    checks: (scope) => ports.checks?.(scope) ?? Promise.resolve([]),
    reviews: (scope) => ports.reviews?.(scope) ?? Promise.resolve([]),
    async usage(scope): Promise<RunUsageFacts | null> {
      const run = observed.get(scope.runId);
      if (!run?.nativeRunToken) return null;
      const budget = ports.manager.getTaskBudget(ports.agentId);
      if (!budget || budget.runId !== run.nativeRunToken) return null;
      return {
        scope,
        source: { ...(sourceAtRun(targets.get(scope.runId)!, run) ?? run.source) },
        accounting: budget.accounting,
        reportedCostUsd: budget.reportedCostUsd,
        inputTokens: budget.inputTokens,
        outputTokens: budget.outputTokens,
        missingCoverage: true,
        observedAt: budget.reportedAt,
      };
    },
    now: ports.now,
  });
  const configuration = (value: ManagedAgent) =>
    createHmac("sha256", secret)
      .update(
        JSON.stringify({
          config: value.config,
          persistence: value.persistence,
          provider: value.provider,
        }),
      )
      .digest("hex");
  const providerBinding = (scope: RunEvidenceScope): ProviderRuntimeBinding | null => {
    const current = agent(),
      session = current.session;
    if (!session || !current.runtimeInfo?.sessionId) return null;
    const inspection = readNativeRuntimeInspection(current);
    const identity = {
      provider: current.provider,
      runtimeId: current.runtimeInfo.provider,
      version: inspection?.engineVersion ?? null,
      sessionId: current.runtimeInfo.sessionId,
      configurationRevision: configuration(current),
    };
    const diagnosticSelection = ports.diagnostic?.capabilities(identity) ?? null;
    const diagnosticReads: Array<() => boolean> = [];
    const boundSource =
      sourceAtRun(targets.get(scope.runId)!, observed.get(scope.runId)) ??
      observed.get(scope.runId)?.source ??
      UNKNOWN_SOURCE;
    const evidence: ProviderCapabilityEvidence[] = [...(runtimeEvidence.get(session) ?? [])].filter(
      (item) => sameRunScope(item.scope, scope),
    );
    // Cached inspection tool outcomes have no exact run/source receipt. Native rows and
    // explicitly requested installed diagnostics below provide qualified observations.
    addConfiguredEvidence(current, inspection, scope, boundSource, identity, evidence);
    const isCurrent = () => {
      try {
        const latest = agent(),
          latestInspection = readNativeRuntimeInspection(latest);
        return (
          currentScope(scope) &&
          latest.session === session &&
          latest.runtimeInfo?.sessionId === identity.sessionId &&
          configuration(latest) === identity.configurationRevision &&
          (latestInspection?.engineVersion ?? null) === identity.version &&
          (!diagnosticSelection || diagnosticSelection.current()) &&
          diagnosticReads.every((readCurrent) => readCurrent())
        );
      } catch {
        return false;
      }
    };
    const diagnose: ProviderRuntimeBinding["diagnose"] = ports.diagnostic
      ? async (capability, assertCurrent, signal) => {
          const diagnosis = await ports.diagnostic!.read(
            scope,
            capability,
            identity,
            () => {
              guard();
              if (!isCurrent())
                throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
              assertCurrent();
            },
            signal,
          );
          diagnosticReads.push(() => diagnosis.current());
          guard();
          if (!isCurrent()) throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
          return diagnosis.evidence;
        }
      : undefined;
    return {
      identity,
      token: session,
      current: isCurrent,
      evidence,
      diagnostics:
        identity.version && diagnosticSelection ? [...diagnosticSelection.capabilities] : [],
      ...(diagnose ? { diagnose } : {}),
    };
  };
  const conformance = createProviderConformanceService({
    current: currentScope,
    authorize: async (scope) => {
      await authorize();
      return currentScope(scope);
    },
    source: () => readSource(),
    runtime: async (scope) => providerBinding(scope),
    now: ports.now,
  });
  const sourceForRow = (
    epoch: string,
    sequence: number,
    turnId: string | undefined,
    live: boolean,
  ) =>
    ports.sourceAtEvent?.(epoch, sequence, turnId) ??
    (live ? ports.observedSource?.() : null) ??
    UNKNOWN_SOURCE;
  const capabilityObservation = (
    target: NativeRuntimeTarget,
    source: RunEvidenceSource,
    capability: ProviderCapabilityEvidence["capability"],
    referenceId: string,
    at: string,
  ) => {
    const binding = providerBinding(target.scope);
    if (!binding) return;
    const entries = runtimeEvidence.get(binding.token) ?? [];
    if (entries.some((item) => item.referenceId === referenceId && item.capability === capability))
      return;
    entries.push({
      scope: { ...target.scope },
      source: { ...source },
      runtime: { ...binding.identity },
      capability,
      stage: "observed",
      status: "supported",
      referenceId,
      observedAt: at,
      origin: "runtime",
      diagnostic: null,
    });
    runtimeEvidence.set(binding.token, entries.slice(-64));
    while (runtimeEvidence.size > 8) runtimeEvidence.delete(runtimeEvidence.keys().next().value!);
  };
  const observeTool = (
    target: NativeRuntimeTarget,
    row: NativeRuntimeTarget["page"]["rows"][number],
    live: boolean,
  ) => {
    const run = observed.get(target.scope.runId)!;
    if (!row.turnId || !run.turnIds.has(row.turnId) || row.item.type !== "tool_call") return;
    const source = sourceForRow(target.page.epoch, row.seqEnd, row.turnId, live);
    const eventId = `${target.page.epoch}:${row.turnId}:${row.item.callId}`;
    for (const event of toolAdapter(row.item, { eventId, at: row.timestamp, source }))
      progress.observe(target.scope, event);
    if (
      row.item.status === "completed" ||
      (row.item.detail.type === "shell" &&
        typeof row.item.detail.exitCode === "number" &&
        Number.isFinite(row.item.detail.exitCode))
    )
      capabilityObservation(target, source, "tools", eventId, row.timestamp);
  };
  const observeLiveTool = (
    event: StreamEnvelope,
    target: NativeRuntimeTarget,
    turnId: string,
    at: string,
  ) => {
    const stream = event.event;
    if (
      stream.type !== "timeline" ||
      stream.item.type !== "tool_call" ||
      !event.epoch ||
      event.seq === undefined
    )
      return;
    const row = {
      seq: event.seq,
      seqStart: event.seq,
      seqEnd: event.seq,
      sourceSeqRanges: [],
      collapsed: [],
      timestamp: at,
      turnId,
      item: stream.item,
    };
    observeTool({ ...target, page: { ...target.page, epoch: event.epoch } }, row, true);
  };
  const observePermission = (
    event: StreamEnvelope,
    target: NativeRuntimeTarget,
    source: RunEvidenceSource,
    turnId: string,
    at: string,
    value: ManagedAgent,
  ) => {
    const stream = event.event;
    if (stream.type !== "permission_requested" && stream.type !== "permission_resolved") return;
    const requestId = stream.type === "permission_requested" ? stream.request.id : stream.requestId;
    progress.observe(target.scope, {
      kind: "wait",
      eventId: `${event.epoch ?? target.page.epoch}:${turnId}:${stream.type}:${requestId}`,
      at,
      source,
      reason: value.pendingPermissions.size ? "permission" : null,
    });
    if (stream.type === "permission_resolved")
      capabilityObservation(
        target,
        source,
        "permissions",
        `${turnId}:permission:${stream.requestId}`,
        at,
      );
  };
  const observeUsage = (
    stream: NativeStream,
    target: NativeRuntimeTarget,
    source: RunEvidenceSource,
    turnId: string,
    at: string,
  ) => {
    if (
      (stream.type === "usage_updated" || stream.type === "turn_completed") &&
      stream.usage &&
      [stream.usage.contextWindowMaxTokens, stream.usage.contextWindowUsedTokens].some(
        (value) => typeof value === "number" && Number.isFinite(value) && value >= 0,
      )
    )
      capabilityObservation(target, source, "context-usage", `${turnId}:context-usage`, at);
  };
  const observeTerminal = (
    stream: NativeStream,
    target: NativeRuntimeTarget,
    run: ObservedRun,
    source: RunEvidenceSource,
    turnId: string,
    at: string,
    value: ManagedAgent,
  ) => {
    const terminal = nativeTerminal(stream);
    if (!terminal || (value.activeTurnId && value.activeTurnId !== turnId)) return;
    run.terminal = terminal;
    run.endedAt = at;
    if (!target.goalId)
      progress.observe(target.scope, {
        kind: "lifecycle",
        eventId: `${turnId}:${stream.type}`,
        at,
        source,
        state: stream.type === "turn_canceled" ? "canceled" : "settled",
      });
  };
  const eventTarget = async (value: ManagedAgent, stream: NativeStream) => {
    if (
      latestTarget &&
      matches(latestTarget) &&
      stream.type !== "turn_started" &&
      !(stream.type === "timeline" && stream.item.type === "user_message")
    )
      return { ...latestTarget, agent: value };
    return await targetFrom(value);
  };
  const observeStartedTurn = (
    stream: NativeStream,
    target: NativeRuntimeTarget,
    run: ObservedRun,
    turnId: string | undefined,
    value: ManagedAgent,
  ) => {
    if (stream.type !== "turn_started" || !turnId || value.activeTurnId !== turnId) return;
    run.nativeTurnId = turnId;
    run.turnIds.add(turnId);
    run.startedAt ??= time(value.activeTurnStartedAt);
    run.terminal = null;
    run.endedAt = null;
    run.source = { ...(sourceAtRun(target, run) ?? UNKNOWN_SOURCE) };
  };
  const onEvent = async (event: AgentManagerEvent) => {
    if (disposed) return;
    // Events observed before a replacement belong to the retired timeline; their async
    // continuations must not re-add evidence after it cleared the scope.
    const generation = timelineGeneration;
    try {
      guard();
      if (event.type === "timeline_replacement" && event.agentId === ports.agentId) {
        timelineGeneration++;
        for (const target of targets.values()) progress.clear(target.scope);
        targets.clear();
        observed.clear();
        runtimeEvidence.clear();
        latestTarget = null;
        return;
      }
      if (event.type !== "agent_stream" || event.agentId !== ports.agentId) return;
      const stream = event.event;
      if (!observedStream(stream)) return;
      const current = agent();
      const target = await eventTarget(current, stream);
      if (!target || generation !== timelineGeneration) return;
      const run = remember(target),
        source = ports.observedSource?.() ?? UNKNOWN_SOURCE;
      progress.begin(target.scope, source);
      progress.updateSource(target.scope, source);
      const at = event.timestamp ?? (ports.now?.() ?? new Date()).toISOString();
      const turnId = "turnId" in stream ? stream.turnId : undefined;
      observeStartedTurn(stream, target, run, turnId, current);
      if (!turnId || !run.turnIds.has(turnId)) return;
      observeLiveTool(event, target, turnId, at);
      observePermission(event, target, source, turnId, at, current);
      observeUsage(stream, target, source, turnId, at);
      observeTerminal(stream, target, run, source, turnId, at, current);
    } catch {
      /* Retired scope/authority has no observable response or background recovery. */
    }
  };
  const load = async () => {
    await authorize();
    const source = await readSource(true),
      sourceGeneration = ports.sourceGeneration?.() ?? null,
      target = await targetFrom(agent());
    await authorize();
    if (target) {
      remember(target);
      progress.begin(target.scope, source);
      progress.updateSource(target.scope, source);
      for (const row of target.page.rows) observeTool(target, row, false);
    }
    if (!unsubscribe)
      unsubscribe = ports.manager.subscribe(onEvent, {
        agentId: ports.agentId,
        replayState: false,
      });
    return { target, source, sourceGeneration };
  };
  const assertGenerationCurrent = (proof: RuntimeResponseProof) => {
    if (
      proof.generation !== timelineGeneration ||
      proof.sourceGeneration !== (ports.sourceGeneration?.() ?? null)
    )
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
  };
  const assertSourceGenerationCurrent = (generation: number | null) => {
    if (generation !== (ports.sourceGeneration?.() ?? null))
      throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
  };
  const assertOwnedResultCurrent = async (result: EngineeringRuntimeResult) => {
    if (result.action === "run.inspect" && result.record)
      await runEvidence.assertResponseCurrent(result.record);
    if (
      (result.action === "provider.inspect" || result.action === "provider.diagnose") &&
      result.report
    )
      await conformance.assertResponseCurrent(result.report);
  };
  return {
    async readRun(runId: string): Promise<EngineeringRuntimeRunLookup | null> {
      const { target, sourceGeneration } = await load();
      if (!target || target.scope.runId !== runId || !matches(target)) return null;
      const native = observed.get(runId);
      if (!native?.nativeRunToken || (!target.nativeRunToken && !native.terminal)) return null;
      const record = await runEvidence.load(target.scope);
      if (!record.run) return null;
      await runEvidence.assertResponseCurrent(record);
      await authorize();
      assertSourceGenerationCurrent(sourceGeneration);
      if (!matches(target)) throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
      return {
        record,
        nativeRunToken: native.nativeRunToken,
        nativeTurnId: target.nativeTurnId ?? (native.terminal ? native.nativeTurnId : null),
        taskCategory: target.request?.taskMode ?? null,
        elapsedMs: elapsedTime(native.startedAt, native.endedAt),
      };
    },
    async execute(input: EngineeringRuntimeInput): Promise<EngineeringRuntimeResult> {
      const { target, source, sourceGeneration } = await load();
      let result: EngineeringRuntimeResult;
      if (input.action === "run.inspect")
        result = {
          action: input.action,
          record: target ? await runEvidence.load(target.scope) : null,
        };
      else if (input.action === "provider.inspect")
        result = {
          action: input.action,
          report: target ? await conformance.inspect(target.scope) : null,
        };
      else if (input.action === "provider.diagnose") {
        if (!target) throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUN_UNAVAILABLE");
        result = {
          action: input.action,
          report: await conformance.diagnose(target.scope, input.capability, input.expected),
        };
      } else
        result = {
          action: input.action,
          snapshot: target ? progress.snapshot(target.scope) : null,
        };
      await authorize();
      if (target && !matches(target))
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
      proofs.set(result, {
        target,
        source: { ...source },
        generation: timelineGeneration,
        sourceGeneration,
      });
      return result;
    },
    async assertResponseCurrent(result: EngineeringRuntimeResult) {
      const proof = proofs.get(result);
      if (!proof) throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_UNBOUND_RESULT");
      assertGenerationCurrent(proof);
      await authorize();
      assertSourceGenerationCurrent(proof.sourceGeneration);
      const source = await readSource();
      if (!sameEvidenceSource(proof.source, source) || (proof.target && !matches(proof.target)))
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
      await assertOwnedResultCurrent(result);
      if (!proof.target && (await targetFrom(agent())))
        throw new EngineeringRuntimeError("AGENT_ENGINEERING_RUNTIME_CHANGED");
      await authorize();
      assertSourceGenerationCurrent(proof.sourceGeneration);
    },
    async responseCurrent(result: EngineeringRuntimeResult) {
      const proof = proofs.get(result);
      try {
        if (
          (result.action === "provider.inspect" || result.action === "provider.diagnose") &&
          result.report &&
          !conformance.responseCurrent(result.report)
        )
          return false;
        return (
          !!proof &&
          proof.generation === timelineGeneration &&
          proof.sourceGeneration === (ports.sourceGeneration?.() ?? null) &&
          !disposed &&
          ports.current() &&
          (proof.target ? matches(proof.target) : !(await targetFrom(agent()))) &&
          (ports.sourceCurrent?.(proof.source) ?? true)
        );
      } catch {
        return false;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      unsubscribe = null;
      runEvidence.dispose();
      conformance.dispose();
      progress.dispose();
      targets.clear();
      observed.clear();
      runtimeEvidence.clear();
      latestTarget = null;
    },
  };
}
