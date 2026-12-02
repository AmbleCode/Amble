import { afterEach, expect, test, vi } from "vitest";
import type {
  AgentEngineeringInput,
  AgentEngineeringResponse,
  AgentEngineeringResult,
} from "@getpaseo/protocol/agent-engineering";
import type { SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type {
  SkillComparisonPreview,
  SkillEffectivenessInput,
  SkillEffectivenessResult,
} from "@getpaseo/protocol/skill-effectiveness";
import { DaemonClient } from "./daemon-client.js";

interface ClientInternals {
  transport: object | null;
  connectionState: { status: string };
  lastServerInfoMessage: { serverId?: string; features: Record<string, unknown> };
  waiters: Set<unknown>;
  resolveWaiters(message: SessionOutboundMessage): void;
  clearWaiters(error: Error): void;
}
const clients: ClientInternals[] = [];
const scope = {
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  cwd: "C:/approved",
};
const input = { ...scope, input: { action: "context.use" as const, planId: "plan" } };
function fixture(feature: unknown = true) {
  const socket = vi.fn();
  const send = vi.fn<(frame: string | Uint8Array | ArrayBuffer) => void>();
  const client = new DaemonClient({
    url: "ws://127.0.0.1:1/ws",
    clientId: "engineering-test",
    webSocketFactory: socket,
  });
  const internal = client as unknown as ClientInternals;
  Object.assign(internal, {
    transport: { send },
    connectionState: { status: "connected" },
    lastServerInfoMessage: {
      serverId: "actual-computer",
      features:
        feature === "absent"
          ? {}
          : {
              agentEngineering: feature,
              configurationPreflight: feature,
              skillEffectiveness: feature,
            },
    },
  });
  clients.push(internal);
  return {
    client,
    internal,
    send,
    socket,
    requestId(index = 0): string {
      return JSON.parse(send.mock.calls[index][0] as string).message.requestId;
    },
  };
}
function reply(requestId: string): AgentEngineeringResponse {
  return {
    type: "workspace.engineering.response",
    payload: {
      requestId,
      ...scope,
      result: {
        action: "context.use",
        planId: "plan",
        text: "Selected reference",
        estimatedBytes: 18,
        selected: [],
      },
    },
  };
}
afterEach(() => {
  for (const client of clients.splice(0)) {
    client.clearWaiters(new Error("Fixture closed"));
    client.transport = null;
  }
  vi.useRealTimers();
});

test.each(["absent", false, "true", 1, null])(
  "old or invalid host advertisement %s sends no engineering request",
  async (feature) => {
    const f = fixture(feature);
    await expect(f.client.agentEngineering(input)).rejects.toThrow("AGENT_ENGINEERING_UNAVAILABLE");
    await expect(
      f.client.inspectConfiguration({ selection: { kind: "skill", id: "selected" } }),
    ).rejects.toThrow("CONFIGURATION_PREFLIGHT_UNAVAILABLE");
    await expect(
      f.client.skillEffectiveness({ projectId: "project", request: { action: "list" } }),
    ).rejects.toThrow("SKILL_EFFECTIVENESS_UNAVAILABLE");
    expect(f.socket).not.toHaveBeenCalled();
    expect(f.send).not.toHaveBeenCalled();
    expect(f.internal.waiters.size).toBe(0);
  },
);

test("real SDK request codec and waiters correlate concurrent responses without crossing requests", async () => {
  const f = fixture();
  const first = f.client.agentEngineering(input);
  const second = f.client.agentEngineering(input);
  const a = f.requestId(),
    b = f.requestId(1);
  expect(a).not.toBe(b);
  expect(JSON.parse(f.send.mock.calls[0][0] as string)).toEqual({
    type: "session",
    message: {
      type: "workspace.engineering.request",
      requestId: a,
      ...input,
    },
  });
  f.internal.resolveWaiters(reply("unrelated"));
  f.internal.resolveWaiters({
    type: "rpc_error",
    payload: {
      requestId: "unrelated",
      requestType: "workspace.engineering.request",
      error: "DENIED",
      code: "DENIED",
    },
  });
  expect(f.internal.waiters.size).toBe(2);
  const secondResponse = reply(b);
  secondResponse.payload.result = {
    action: "context.use",
    planId: "plan",
    text: "Second",
    estimatedBytes: 6,
    selected: [],
  };
  f.internal.resolveWaiters(secondResponse);
  await expect(second).resolves.toEqual(secondResponse.payload.result);
  expect(f.internal.waiters.size).toBe(1);
  f.internal.resolveWaiters(reply(a));
  await expect(first).resolves.toEqual(reply(a).payload.result);
  expect(f.internal.waiters.size).toBe(0);
});

test.each(["workspaceId", "projectId", "agentId", "cwd", "action"] as const)(
  "SDK rejects a correlated response with changed %s",
  async (field) => {
    const f = fixture();
    const pending = f.client.agentEngineering(input);
    const response = reply(f.requestId());
    if (field === "action") response.payload.result = { action: "project.evidence", evidence: [] };
    else response.payload[field] = "foreign";
    f.internal.resolveWaiters(response);
    await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
    expect(f.internal.waiters.size).toBe(0);
  },
);

test("SDK reports only the correlated host denial and releases its waiter", async () => {
  const f = fixture();
  const pending = f.client.agentEngineering(input);
  f.internal.resolveWaiters({
    type: "rpc_error",
    payload: {
      requestId: f.requestId(),
      requestType: "workspace.engineering.request",
      error: "AGENT_ENGINEERING_DENIED",
      code: "AGENT_ENGINEERING_DENIED",
    },
  });
  await expect(pending).rejects.toThrow("AGENT_ENGINEERING_DENIED");
  expect(f.internal.waiters.size).toBe(0);
});

test.each(["original", "substituted"] as const)(
  "pending SDK request binds its sent scope even when caller mutates input (%s reply)",
  async (kind) => {
    const f = fixture();
    const mutable = { ...input, input: { ...input.input } };
    const pending = f.client.agentEngineering(mutable);
    mutable.projectId = "foreign";
    mutable.workspaceId = "foreign";
    mutable.agentId = "foreign";
    mutable.cwd = "C:/foreign";
    const response = reply(f.requestId());
    if (kind === "substituted")
      Object.assign(response.payload, {
        projectId: mutable.projectId,
        workspaceId: mutable.workspaceId,
        agentId: mutable.agentId,
        cwd: mutable.cwd,
      });
    f.internal.resolveWaiters(response);
    if (kind === "original") await expect(pending).resolves.toEqual(response.payload.result);
    else await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
  },
);

test.each(["original", "substituted"] as const)(
  "configuration SDK binds sent project and selection despite mutable inputs (%s reply)",
  async (kind) => {
    const f = fixture();
    const mutable = {
      projectId: "project",
      selection: { kind: "skill" as "skill" | "plugin", id: "selected" },
    };
    const pending = f.client.inspectConfiguration(mutable);
    mutable.projectId = "foreign";
    mutable.selection.id = "substituted";
    mutable.selection.kind = "plugin";
    const payload = {
      requestId: f.requestId(),
      projectId: kind === "original" ? "project" : mutable.projectId,
      selection:
        kind === "original" ? { kind: "skill" as const, id: "selected" } : { ...mutable.selection },
      result: {
        version: 1 as const,
        status: "complete" as const,
        diagnostic: null,
        binding: "a".repeat(64),
        sourceDigest: "b".repeat(64),
        findings: [],
        filesScanned: 1,
        bytesScanned: 2,
        staticOnly: true as const,
        executionAuthorized: false as const,
      },
    };
    f.internal.resolveWaiters({ type: "host.configuration.preflight.response", payload });
    if (kind === "original") await expect(pending).resolves.toEqual(payload);
    else await expect(pending).rejects.toThrow("CONFIGURATION_PREFLIGHT_REVIEW_CHANGED");
  },
);

test.each(["original", "substituted"] as const)(
  "SDK retains the sent action despite mutable nested input (%s reply)",
  async (kind) => {
    const f = fixture();
    const mutable: Parameters<DaemonClient["agentEngineering"]>[0] = {
      ...input,
      input: { ...input.input },
    };
    const pending = f.client.agentEngineering(mutable);
    mutable.input = {
      action: "project.evidence",
      conversationId: "agent",
      messageIds: ["message"],
    };
    const response = reply(f.requestId());
    if (kind === "substituted")
      response.payload.result = { action: "project.evidence", evidence: [] };
    f.internal.resolveWaiters(response);
    if (kind === "original") await expect(pending).resolves.toEqual(response.payload.result);
    else await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
  },
);

test.each(["original", "substituted"] as const)(
  "skill SDK binds sent project despite mutable inputs (%s reply)",
  async (kind) => {
    const f = fixture();
    const mutable = { projectId: "project", request: { action: "list" as const } };
    const pending = f.client.skillEffectiveness(mutable);
    mutable.projectId = "foreign";
    const result = { type: "outcomes" as const, outcomes: [] };
    f.internal.resolveWaiters({
      type: "project.skill_effectiveness.response",
      payload: {
        requestId: f.requestId(),
        projectId: kind === "original" ? "project" : mutable.projectId,
        result,
      },
    });
    if (kind === "original") await expect(pending).resolves.toEqual(result);
    else await expect(pending).rejects.toThrow("SKILL_EFFECTIVENESS_SCOPE_CHANGED");
  },
);

type SkillAction = SkillEffectivenessInput["action"];
function skillRequest(action: SkillAction): SkillEffectivenessInput {
  const baseline = { id: "selected-skill", version: "1", digest: "a".repeat(64) };
  const candidate = { id: "selected-skill", version: "2", digest: "b".repeat(64) };
  if (action === "list") return { action };
  if (action === "record") return { action, runId: "selected-run", skill: candidate };
  if (action === "previewComparison")
    return { action, baseline, candidate, evaluationAgentId: "selected-agent" };
  return {
    action,
    baseline,
    candidate,
    evaluationAgentId: "selected-agent",
    expectedPreviewId: "c".repeat(64),
  };
}
function comparisonPreview(): SkillComparisonPreview {
  const request = skillRequest("previewComparison");
  if (request.action !== "previewComparison") throw new Error("Fixture action");
  const profile = {
    version: 1 as const,
    retrieval: "agent" as const,
    evidence: "head" as const,
    bytesPerSource: 1024 as const,
    verification: "citations" as const,
  };
  return {
    type: "comparison-preview",
    previewId: "c".repeat(64),
    baseline: request.baseline,
    candidate: request.candidate,
    profiles: {
      baseline: { ...profile },
      candidate: { ...profile },
      baselineDigest: "d".repeat(64),
      candidateDigest: "e".repeat(64),
    },
    source: {
      agentId: "selected-agent",
      provider: "codex",
      model: "selected-model",
      thinkingOptionId: null,
      revision: "source-revision",
    },
    benchmark: { id: "held-out", revision: "benchmark-revision" },
    limits: {
      maxTotalModelCalls: 8,
      maxModelCallsPerTask: 1,
      maxProposals: 0,
      maxTaskMs: 30000,
      maxRunMs: 300000,
      maxCostUsd: null,
    },
    experimentConsent: true,
    staticPreview: true,
    executionStarted: false,
  };
}
function skillResult(action: SkillAction): SkillEffectivenessResult {
  if (action === "list") return { type: "outcomes", outcomes: [] };
  if (action === "record") {
    const request = skillRequest("record");
    if (request.action !== "record") throw new Error("Fixture action");
    return {
      type: "recorded",
      outcome: {
        id: "outcome",
        projectId: "project",
        skill: request.skill,
        recordedAt: "2026-10-24T00:00:00.000Z",
        observation: {
          runId: request.runId,
          runRevision: "run-revision",
          sourceRevision: "source-revision",
          taskCategory: "bounded-test",
          provider: "codex",
          model: "selected-model",
          selected: true,
          loaded: false,
          observedUse: false,
          verification: [],
          corrections: null,
          usage: {
            inputTokens: null,
            outputTokens: null,
            costUsd: null,
            elapsedMs: null,
            coverage: "unavailable",
          },
        },
      },
    };
  }
  const preview = comparisonPreview();
  if (action === "previewComparison") return preview;
  return {
    type: "comparison",
    baseline: preview.baseline,
    candidate: preview.candidate,
    freezeId: "freeze",
    reviewedPreview: preview,
    benchmark: preview.benchmark,
    identity: {
      provider: "codex",
      model: "selected-model",
      measurement: "simulated",
      pricing: "free-only",
    },
    status: "completed",
    accountingComplete: true,
    selectionLocked: true,
    evaluationOpened: true,
    pairedHeldOutCases: 2,
    baselineSummary: { count: 2, correct: 1 },
    candidateSummary: { count: 2, correct: 1 },
    failures: 0,
    totalUsage: {
      modelCalls: 8,
      inputTokens: null,
      outputTokens: null,
      costUsd: null,
      elapsedMs: 10,
    },
    automaticPublication: false,
    provenQualityGain: false,
    limits: preview.limits,
  };
}
function skillReply(requestId: string, result: SkillEffectivenessResult): SessionOutboundMessage {
  return {
    type: "project.skill_effectiveness.response",
    payload: { requestId, projectId: "project", result },
  };
}

test.each(["list", "record", "previewComparison", "compare"] as const)(
  "skill %s accepts only its corresponding exact request and response",
  async (action) => {
    const f = fixture();
    const request = skillRequest(action);
    const pending = f.client.skillEffectiveness({ projectId: "project", request });
    expect(JSON.parse(f.send.mock.calls[0][0] as string).message).toEqual({
      type: "project.skill_effectiveness.request",
      requestId: f.requestId(),
      projectId: "project",
      request,
    });
    const result = skillResult(action);
    f.internal.resolveWaiters(skillReply(f.requestId(), result));
    await expect(pending).resolves.toEqual(result);
    expect(f.internal.waiters.size).toBe(0);
  },
);

test.each(["list", "record", "previewComparison", "compare"] as const)(
  "skill %s rejects a correlated result for another action",
  async (action) => {
    const f = fixture();
    const pending = f.client.skillEffectiveness({
      projectId: "project",
      request: skillRequest(action),
    });
    f.internal.resolveWaiters(
      skillReply(f.requestId(), skillResult(action === "list" ? "record" : "list")),
    );
    await expect(pending).rejects.toThrow("SKILL_EFFECTIVENESS_SCOPE_CHANGED");
  },
);

const foreignSkills: {
  label: string;
  action: SkillAction;
  change(result: SkillEffectivenessResult): SkillEffectivenessResult;
}[] = [
  {
    label: "list outcome project",
    action: "list",
    change() {
      const result = skillResult("record");
      if (result.type !== "recorded") throw new Error("Fixture type");
      return {
        type: "outcomes",
        outcomes: [
          { ...result.outcome, projectId: "foreign", freshness: "current", withdrawn: false },
        ],
      };
    },
  },
  {
    label: "record outcome project",
    action: "record",
    change(result) {
      if (result.type !== "recorded") throw new Error("Fixture type");
      result.outcome.projectId = "foreign";
      return result;
    },
  },
  {
    label: "record run ID",
    action: "record",
    change(result) {
      if (result.type !== "recorded") throw new Error("Fixture type");
      result.outcome.observation.runId = "foreign";
      return result;
    },
  },
  ...(["id", "version", "digest"] as const).map((field) => ({
    label: `record skill ${field}`,
    action: "record" as const,
    change(result: SkillEffectivenessResult) {
      if (result.type !== "recorded") throw new Error("Fixture type");
      result.outcome.skill[field] = field === "digest" ? "f".repeat(64) : "foreign";
      return result;
    },
  })),
  ...(["previewComparison", "compare"] as const).flatMap((action) =>
    (["baseline", "candidate"] as const)
      .map((version) => ({
        label: `${action} ${version} version`,
        action,
        change(result: SkillEffectivenessResult) {
          if (result.type !== "comparison-preview" && result.type !== "comparison")
            throw new Error("Fixture type");
          result[version] = Object.assign({}, result[version], { version: "foreign" });
          return result;
        },
      }))
      .concat({
        label: `${action} selected evaluation source`,
        action,
        change(result: SkillEffectivenessResult) {
          if (result.type === "comparison-preview") result.source.agentId = "foreign";
          else if (result.type === "comparison") result.reviewedPreview.source.agentId = "foreign";
          else throw new Error("Fixture type");
          return result;
        },
      }),
  ),
  {
    label: "comparison expected preview",
    action: "compare",
    change(result) {
      if (result.type !== "comparison") throw new Error("Fixture type");
      result.reviewedPreview.previewId = "f".repeat(64);
      return result;
    },
  },
];
test.each(foreignSkills)("skill result rejects $label", async ({ action, change }) => {
  const f = fixture();
  const pending = f.client.skillEffectiveness({
    projectId: "project",
    request: skillRequest(action),
  });
  f.internal.resolveWaiters(skillReply(f.requestId(), change(skillResult(action))));
  await expect(pending).rejects.toThrow("SKILL_EFFECTIVENESS_SCOPE_CHANGED");
  expect(f.internal.waiters.size).toBe(0);
});

test.each(["record", "previewComparison", "compare"] as const)(
  "skill %s snapshots the full nested request before awaiting",
  async (action) => {
    const f = fixture();
    const request = skillRequest(action);
    const pending = f.client.skillEffectiveness({ projectId: "project", request });
    if (request.action === "record") {
      request.runId = "foreign-run";
      request.skill.id = "foreign-skill";
      request.skill.version = "foreign-version";
      request.skill.digest = "f".repeat(64);
    } else if (request.action === "previewComparison" || request.action === "compare") {
      request.baseline.id = "foreign-baseline";
      request.baseline.version = "foreign-version";
      request.baseline.digest = "f".repeat(64);
      request.candidate.id = "foreign-candidate";
      request.candidate.version = "foreign-version";
      request.candidate.digest = "f".repeat(64);
      request.evaluationAgentId = "foreign-agent";
      if (request.action === "compare") request.expectedPreviewId = "f".repeat(64);
    }
    Object.assign(request, { action: "list" });
    f.internal.resolveWaiters(skillReply(f.requestId(), skillResult(action)));
    await expect(pending).resolves.toEqual(skillResult(action));
    expect(f.send).toHaveBeenCalledOnce();
  },
);

test.each(["list", "record", "previewComparison", "compare"] as const)(
  "skill %s keeps its bounded timeout and never retries",
  async (action) => {
    vi.useFakeTimers();
    const f = fixture();
    const pending = f.client.skillEffectiveness({
      projectId: "project",
      request: skillRequest(action),
    });
    const rejected = expect(pending).rejects.toMatchObject({ code: "DAEMON_REQUEST_TIMEOUT" });
    await vi.advanceTimersByTimeAsync(29999);
    expect(f.internal.waiters.size).toBe(1);
    if (action === "compare") {
      await vi.advanceTimersByTimeAsync(300000);
      expect(f.internal.waiters.size).toBe(1);
    }
    await vi.advanceTimersByTimeAsync(2);
    await rejected;
    expect(f.internal.waiters.size).toBe(0);
    expect(f.send).toHaveBeenCalledOnce();
    expect(f.socket).not.toHaveBeenCalled();
  },
);

const assignment = {
  objective: "Read selected evidence",
  ownedArea: "transport",
  knownFiles: [],
  decisions: [],
  evidenceNeeded: ["Current source"],
};
const runtimeIdentity = {
  provider: "codex",
  runtimeId: "codex",
  version: "1",
  sessionId: "native-session",
  configurationRevision: "configuration",
};
type ScopedAction =
  | "context.prepare"
  | "retrieval.start"
  | "retrieval.round"
  | "retrieval.finish"
  | "run.inspect"
  | "provider.inspect"
  | "provider.diagnose"
  | "progress.inspect";
const scopedActions: ScopedAction[] = [
  "context.prepare",
  "retrieval.start",
  "retrieval.round",
  "retrieval.finish",
  "run.inspect",
  "provider.inspect",
  "provider.diagnose",
  "progress.inspect",
];
function scopedInput(action: ScopedAction): AgentEngineeringInput {
  if (action === "context.prepare")
    return {
      action,
      request: { objective: "Selected guidance", mode: "manual", selectedIds: [], excludedIds: [] },
    };
  if (action === "retrieval.start") return { action, packet: structuredClone(assignment) };
  if (action === "retrieval.round")
    return { action, id: "retrieval", query: "source", channels: ["lexical"] };
  if (action === "retrieval.finish") return { action, id: "retrieval", unresolved: [] };
  if (action === "provider.diagnose")
    return { action, capability: "tools", expected: { ...runtimeIdentity } };
  return { action };
}
function scopedResult(action: ScopedAction): AgentEngineeringResult {
  const nested = {
    projectId: scope.projectId,
    workspaceId: scope.workspaceId,
    agentId: scope.agentId,
  };
  if (action === "context.prepare")
    return {
      action,
      plan: {
        id: "plan",
        scope: nested,
        objective: "Selected guidance",
        mode: "manual",
        selected: [],
        available: [],
        excluded: [],
        maxBytes: 24576,
        estimatedBytes: 0,
        createdAt: "2026-10-24T00:00:00.000Z",
      },
    };
  if (action === "retrieval.start" || action === "retrieval.round" || action === "retrieval.finish")
    return {
      action,
      report: {
        id: "retrieval",
        scope: nested,
        packet: structuredClone(assignment),
        rounds: [],
        results: [],
        missingDependencies: [],
        limitReached: false,
        limits: { rounds: 3, results: 30, bytes: 24576 },
      },
    };
  const runtimeScope = { ...nested, computerId: "actual-computer", runId: "run" };
  const source = { revision: "source", policyRevision: "policy" };
  if (action === "run.inspect")
    return {
      action,
      record: {
        version: 1,
        scope: runtimeScope,
        currentSource: source,
        observedAt: "2026-10-24T00:00:00.000Z",
        run: null,
        checks: [],
        reviews: [],
        usage: null,
        coverage: { run: "unknown", checks: "unknown", review: "unknown", usage: "unknown" },
        blockers: [],
      },
    };
  if (action === "progress.inspect")
    return {
      action,
      snapshot: {
        scope: runtimeScope,
        source,
        historySize: 0,
        historyLimit: 64,
        coverage: "unknown",
        waiting: null,
        ended: false,
        advisories: [],
      },
    };
  return {
    action,
    report: {
      version: 1,
      scope: runtimeScope,
      source,
      runtime: { ...runtimeIdentity },
      observedAt: "2026-10-24T00:00:00.000Z",
      diagnostic: null,
      capabilities: (
        [
          "instructions",
          "instruction-consumption",
          "tools",
          "permissions",
          "review",
          "goals",
          "context-usage",
          "compaction",
        ] as const
      ).map((capability) => ({
        capability,
        configured: "unknown",
        delivered: "unknown",
        observed: "unknown",
        freshness: "unknown",
        evidence: [],
        diagnosticAvailable: false,
        blocker: null,
      })),
    },
  };
}
function resultScope(result: AgentEngineeringResult) {
  if (result.action === "context.prepare") return result.plan.scope;
  if (
    result.action === "retrieval.start" ||
    result.action === "retrieval.round" ||
    result.action === "retrieval.finish"
  )
    return result.report.scope;
  if (result.action === "run.inspect" && result.record) return result.record.scope;
  if (
    (result.action === "provider.inspect" || result.action === "provider.diagnose") &&
    result.report
  )
    return result.report.scope;
  if (result.action === "progress.inspect" && result.snapshot) return result.snapshot.scope;
  throw new Error("Fixture missing nested scope");
}
function engineeringReply(
  requestId: string,
  result: AgentEngineeringResult,
): AgentEngineeringResponse {
  return { type: "workspace.engineering.response", payload: { requestId, ...scope, result } };
}

test.each(scopedActions)(
  "engineering %s accepts exact nested scope in its correlated reply",
  async (action) => {
    const f = fixture();
    const pending = f.client.agentEngineering({ ...scope, input: scopedInput(action) });
    const result = scopedResult(action);
    f.internal.resolveWaiters(engineeringReply(f.requestId(), result));
    await expect(pending).resolves.toEqual(result);
  },
);

test.each(
  scopedActions.flatMap((action) =>
    (["projectId", "workspaceId", "agentId"] as const).map((field) => ({ action, field })),
  ),
)(
  "engineering $action rejects nested $field despite a matching envelope",
  async ({ action, field }) => {
    const f = fixture();
    const pending = f.client.agentEngineering({ ...scope, input: scopedInput(action) });
    const result = scopedResult(action);
    resultScope(result)[field] = "foreign";
    f.internal.resolveWaiters(engineeringReply(f.requestId(), result));
    await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
    expect(f.internal.waiters.size).toBe(0);
  },
);

test.each(["run.inspect", "provider.inspect", "provider.diagnose", "progress.inspect"] as const)(
  "engineering %s rejects another computer inside the runtime scope",
  async (action) => {
    const f = fixture();
    const pending = f.client.agentEngineering({ ...scope, input: scopedInput(action) });
    const result = scopedResult(action);
    const nested = resultScope(result);
    if (!("computerId" in nested)) throw new Error("Fixture runtime scope");
    nested.computerId = "foreign-computer";
    f.internal.resolveWaiters(engineeringReply(f.requestId(), result));
    await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
  },
);

test.each(["context.use", "retrieval.round", "retrieval.finish"] as const)(
  "engineering %s binds the exact sent plan/report ID after caller mutation",
  async (action) => {
    const f = fixture();
    const request: AgentEngineeringInput =
      action === "context.use" ? { action, planId: "plan" } : scopedInput(action);
    const pending = f.client.agentEngineering({ ...scope, input: request });
    if (request.action === "context.use") request.planId = "foreign";
    else if (request.action === "retrieval.round" || request.action === "retrieval.finish")
      request.id = "foreign";
    const result = action === "context.use" ? reply("unused").payload.result : scopedResult(action);
    f.internal.resolveWaiters(engineeringReply(f.requestId(), result));
    await expect(pending).resolves.toEqual(result);
  },
);

test.each(["context.use", "retrieval.round", "retrieval.finish"] as const)(
  "engineering %s rejects a different returned plan/report ID",
  async (action) => {
    const f = fixture();
    const request: AgentEngineeringInput =
      action === "context.use" ? { action, planId: "plan" } : scopedInput(action);
    const pending = f.client.agentEngineering({ ...scope, input: request });
    const result = action === "context.use" ? reply("unused").payload.result : scopedResult(action);
    if (result.action === "context.use") result.planId = "foreign";
    else if (result.action === "retrieval.round" || result.action === "retrieval.finish")
      result.report.id = "foreign";
    f.internal.resolveWaiters(engineeringReply(f.requestId(), result));
    await expect(pending).rejects.toThrow("AGENT_ENGINEERING_SCOPE_CHANGED");
  },
);
