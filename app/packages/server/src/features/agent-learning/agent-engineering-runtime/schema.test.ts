import { expect, it } from "vitest";
import {
  AgentEngineeringRuntimeInputSchema,
  AgentEngineeringRuntimeResultSchema,
  RunEvidenceRecordSchema,
  ProviderConformanceReportSchema,
  ProgressSnapshotSchema,
} from "@getpaseo/protocol/agent-engineering-runtime";

const scope = {
  computerId: "computer",
  projectId: "project",
  workspaceId: "workspace",
  agentId: "agent",
  runId: "request",
};
const source = { revision: "source", policyRevision: "policy" };
const at = "2026-10-24T12:00:00Z";
const runtime = {
  provider: "codex",
  runtimeId: "codex",
  version: "0.159.2",
  sessionId: "native",
  configurationRevision: "configuration",
};
const capabilities = [
  "instructions",
  "instruction-consumption",
  "tools",
  "permissions",
  "review",
  "goals",
  "context-usage",
  "compaction",
] as const;

it("keeps runtime actions bounded and never accepts native tokens or extra authority from the wire", () => {
  expect(
    AgentEngineeringRuntimeInputSchema.safeParse({
      action: "provider.diagnose",
      capability: "tools",
      expected: runtime,
    }).success,
  ).toBe(true);
  expect(
    AgentEngineeringRuntimeInputSchema.safeParse({
      action: "run.inspect",
      nativeRunToken: "private-token",
    }).success,
  ).toBe(false);
  expect(
    AgentEngineeringRuntimeInputSchema.safeParse({
      action: "provider.diagnose",
      capability: "execute",
      expected: runtime,
    }).success,
  ).toBe(false);
  expect(
    AgentEngineeringRuntimeResultSchema.safeParse({
      action: "run.inspect",
      record: null,
      nativeRunToken: "private-token",
    }).success,
  ).toBe(false);
});

it("denies cross-scope or stale facts represented as current run evidence", () => {
  const record = {
    version: 1,
    scope,
    currentSource: source,
    observedAt: at,
    run: {
      scope,
      source,
      requestId: "request",
      request: "Canonical request",
      producer: { agentId: "agent", provider: "codex", model: null, sessionId: "native" },
      contextPlanId: null,
      startedAt: at,
      endedAt: null,
      settlement: "running",
      goal: { id: null, authority: "unknown", status: null },
      blockers: [],
      freshness: "current",
    },
    checks: [],
    reviews: [],
    usage: null,
    coverage: { run: "current", checks: "missing", review: "missing", usage: "missing" },
    blockers: [],
  };
  expect(RunEvidenceRecordSchema.safeParse(record).success).toBe(true);
  expect(
    RunEvidenceRecordSchema.safeParse({
      ...record,
      run: { ...record.run, scope: { ...scope, agentId: "other" } },
    }).success,
  ).toBe(false);
  expect(
    RunEvidenceRecordSchema.safeParse({
      ...record,
      run: { ...record.run, source: { ...source, revision: "earlier-source" } },
    }).success,
  ).toBe(false);
  expect(
    RunEvidenceRecordSchema.safeParse({
      ...record,
      run: { ...record.run, request: "x".repeat(4001) },
    }).success,
  ).toBe(false);
});

it("requires evidence for provider statuses with the exact capability, runtime, source and native version", () => {
  const evidence = {
    scope,
    source,
    runtime,
    capability: "tools",
    stage: "observed",
    status: "supported",
    referenceId: "actual-result",
    observedAt: at,
    origin: "installed-diagnostic",
    diagnostic: null,
  };
  const report = {
    version: 1,
    scope,
    source,
    runtime,
    observedAt: at,
    diagnostic: null,
    capabilities: capabilities.map((capability) => ({
      capability,
      configured: "unknown",
      delivered: "unknown",
      observed: capability === "tools" ? "supported" : "unknown",
      freshness: capability === "tools" ? "current" : "missing",
      evidence: capability === "tools" ? [evidence] : [],
      diagnosticAvailable: capability === "tools",
      blocker: null,
    })),
  };
  expect(ProviderConformanceReportSchema.safeParse(report).success).toBe(true);
  const corrupt = (next: object) => ({
    ...report,
    capabilities: report.capabilities.map((row) =>
      row.capability === "tools" ? { ...row, evidence: [{ ...evidence, ...next }] } : row,
    ),
  });
  expect(
    ProviderConformanceReportSchema.safeParse(corrupt({ capability: "compaction" })).success,
  ).toBe(false);
  expect(
    ProviderConformanceReportSchema.safeParse(corrupt({ scope: { ...scope, runId: "unrelated" } }))
      .success,
  ).toBe(false);
  expect(
    ProviderConformanceReportSchema.safeParse(corrupt({ origin: "instruction-transport" })).success,
  ).toBe(false);
  const withoutVersion = ProviderConformanceReportSchema.parse(report);
  withoutVersion.runtime!.version = null;
  for (const row of withoutVersion.capabilities)
    for (const item of row.evidence) item.runtime.version = null;
  expect(ProviderConformanceReportSchema.safeParse(withoutVersion).success).toBe(false);
});

it("rejects forged progress scopes, duplicate event counts and unbounded histories", () => {
  const warning = {
    id: "warning",
    scope,
    source,
    operation: "Run command",
    reason: "repeated-failure",
    failureCode: "COMMAND_EXIT_NONZERO",
    attempts: 3,
    eventIds: ["actual1", "actual2", "actual3"],
    firstObservedAt: at,
    lastObservedAt: at,
    state: "active",
    recovery: "Review the actual failure",
    advisory: true,
  };
  const snapshot = {
    scope,
    source,
    historySize: 3,
    historyLimit: 64,
    coverage: "observed",
    waiting: null,
    ended: false,
    advisories: [warning],
  };
  expect(ProgressSnapshotSchema.safeParse(snapshot).success).toBe(true);
  expect(ProgressSnapshotSchema.safeParse({ ...snapshot, historySize: 65 }).success).toBe(false);
  expect(
    ProgressSnapshotSchema.safeParse({
      ...snapshot,
      advisories: [{ ...warning, scope: { ...scope, projectId: "other-project" } }],
    }).success,
  ).toBe(false);
  expect(
    ProgressSnapshotSchema.safeParse({
      ...snapshot,
      advisories: [{ ...warning, eventIds: ["actual1", "actual1", "actual1"] }],
    }).success,
  ).toBe(false);
});
