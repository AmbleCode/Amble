import { z } from "zod";

const id = z.string().min(1).max(256);
const revision = z.string().min(1).max(1000).nullable();
const timestamp = z.string().datetime({ offset: true });
const code = z.string().regex(/^[A-Z0-9_:-]{1,160}$/);
const amount = z.number().finite().nonnegative().nullable();
export const EvidenceFreshnessSchema = z.enum(["current", "stale", "unknown", "missing"]);
export const RunEvidenceScopeSchema = z.strictObject({
  computerId: id,
  projectId: id,
  workspaceId: id,
  agentId: id,
  runId: id,
});
export const RunEvidenceSourceSchema = z.strictObject({ revision, policyRevision: revision });
const sameScope = (
  left: z.infer<typeof RunEvidenceScopeSchema>,
  right: z.infer<typeof RunEvidenceScopeSchema>,
) =>
  left.computerId === right.computerId &&
  left.projectId === right.projectId &&
  left.workspaceId === right.workspaceId &&
  left.agentId === right.agentId &&
  left.runId === right.runId;
const sameSource = (
  left: z.infer<typeof RunEvidenceSourceSchema>,
  right: z.infer<typeof RunEvidenceSourceSchema>,
) => left.revision === right.revision && left.policyRevision === right.policyRevision;
const identity = z.strictObject({
  agentId: id,
  provider: z.string().min(1).max(256),
  model: z.string().max(500).nullable(),
  sessionId: z.string().min(1).max(512).nullable(),
});
const binding = { scope: RunEvidenceScopeSchema, source: RunEvidenceSourceSchema };
const blocker = z.strictObject({ code, message: z.string().min(1).max(2000) });
export const RunFactsSchema = z.strictObject({
  ...binding,
  requestId: z.string().min(1).max(1000),
  request: z.string().max(4000),
  producer: identity,
  contextPlanId: z.string().min(1).max(256).nullable(),
  startedAt: timestamp.nullable(),
  endedAt: timestamp.nullable(),
  settlement: z.enum(["pending", "running", "waiting", "settled", "failed", "canceled", "unknown"]),
  goal: z.strictObject({
    id: z.string().min(1).max(512).nullable(),
    authority: z.enum(["native", "managed", "unknown"]),
    status: z.string().min(1).max(100).nullable(),
  }),
  blockers: z.array(blocker).max(40),
  freshness: EvidenceFreshnessSchema,
});
export const RunCheckFactsSchema = z.strictObject({
  ...binding,
  receiptId: z.string().min(1).max(512),
  producer: identity,
  kind: z.enum(["test", "browser", "lint", "typecheck", "build"]),
  label: z.string().min(1).max(500),
  status: z.enum(["running", "passed", "failed", "completed", "unknown"]),
  structured: z.boolean(),
  observedAt: timestamp.nullable(),
  freshness: EvidenceFreshnessSchema,
});
export const RunReviewFactsSchema = z.strictObject({
  ...binding,
  receiptId: z.string().min(1).max(512),
  reviewer: identity,
  outcome: z.enum(["findings", "no-findings", "unknown"]),
  independence: z.enum(["qualified", "not-independent", "unknown"]),
  observedAt: timestamp.nullable(),
  freshness: EvidenceFreshnessSchema,
});
export const RunUsageFactsSchema = z.strictObject({
  ...binding,
  accounting: z.enum(["managed_request_deltas", "provider_reported", "native_unknown"]),
  reportedCostUsd: amount,
  inputTokens: amount,
  outputTokens: amount,
  missingCoverage: z.boolean(),
  observedAt: timestamp.nullable(),
});
export const RunEvidenceRecordSchema = z
  .strictObject({
    version: z.literal(1),
    scope: RunEvidenceScopeSchema,
    currentSource: RunEvidenceSourceSchema,
    observedAt: timestamp,
    run: RunFactsSchema.nullable(),
    checks: z.array(RunCheckFactsSchema).max(200),
    reviews: z.array(RunReviewFactsSchema).max(200),
    usage: RunUsageFactsSchema.nullable(),
    coverage: z.strictObject({
      run: EvidenceFreshnessSchema,
      checks: EvidenceFreshnessSchema,
      review: EvidenceFreshnessSchema,
      usage: EvidenceFreshnessSchema,
    }),
    blockers: z.array(blocker).max(640),
  })
  .superRefine((value, context) => {
    const facts = [
      ...(value.run ? [value.run] : []),
      ...value.checks,
      ...value.reviews,
      ...(value.usage ? [value.usage] : []),
    ];
    if (facts.some((item) => !sameScope(item.scope, value.scope)))
      context.addIssue({ code: "custom", message: "Run evidence scope mismatch" });
    if (
      facts.some(
        (item) =>
          "freshness" in item &&
          item.freshness === "current" &&
          !sameSource(item.source, value.currentSource),
      )
    )
      context.addIssue({ code: "custom", message: "Current evidence source mismatch" });
  });
export const ProviderCapabilitySchema = z.enum([
  "instructions",
  "instruction-consumption",
  "tools",
  "permissions",
  "review",
  "goals",
  "context-usage",
  "compaction",
]);
export const ProviderRuntimeIdentitySchema = z.strictObject({
  provider: z.string().min(1).max(256),
  runtimeId: z.string().min(1).max(256),
  version: z.string().min(1).max(100).nullable(),
  sessionId: z.string().min(1).max(512),
  configurationRevision: z.string().min(1).max(1000),
});
const support = z.enum(["supported", "unsupported", "unknown"]);
export const ProviderCapabilityEvidenceSchema = z.strictObject({
  ...binding,
  runtime: ProviderRuntimeIdentitySchema,
  capability: ProviderCapabilitySchema,
  stage: z.enum(["configured", "delivered", "observed"]),
  status: support,
  referenceId: z.string().min(1).max(1000),
  observedAt: timestamp.nullable(),
  origin: z.enum(["runtime", "instruction-transport", "installed-diagnostic"]),
  diagnostic: code.nullable(),
});
export const ProviderCapabilityReportSchema = z.strictObject({
  capability: ProviderCapabilitySchema,
  configured: support,
  delivered: support,
  observed: support,
  freshness: EvidenceFreshnessSchema,
  evidence: z.array(ProviderCapabilityEvidenceSchema).max(160),
  diagnosticAvailable: z.boolean(),
  blocker: code.nullable(),
});
export const ProviderConformanceReportSchema = z
  .strictObject({
    version: z.literal(1),
    scope: RunEvidenceScopeSchema,
    source: RunEvidenceSourceSchema,
    runtime: ProviderRuntimeIdentitySchema.nullable(),
    observedAt: timestamp,
    capabilities: z.array(ProviderCapabilityReportSchema).length(8),
    diagnostic: code.nullable(),
  })
  .superRefine((value, context) => {
    if (
      new Set(value.capabilities.map((item) => item.capability)).size !== value.capabilities.length
    )
      context.addIssue({
        code: "custom",
        path: ["capabilities"],
        message: "Duplicate provider capability",
      });
    if (value.capabilities.reduce((count, item) => count + item.evidence.length, 0) > 160)
      context.addIssue({
        code: "custom",
        path: ["capabilities"],
        message: "Provider evidence limit exceeded",
      });
    for (const capability of value.capabilities) {
      if (
        capability.evidence.some(
          (item) =>
            item.capability !== capability.capability ||
            !sameScope(item.scope, value.scope) ||
            !sameSource(item.source, value.source) ||
            !value.runtime ||
            JSON.stringify(item.runtime) !== JSON.stringify(value.runtime),
        )
      )
        context.addIssue({
          code: "custom",
          path: ["capabilities"],
          message: "Provider evidence identity mismatch",
        });
      for (const stage of ["configured", "delivered", "observed"] as const) {
        if (
          capability[stage] !== "unknown" &&
          !capability.evidence.some(
            (item) =>
              item.stage === stage &&
              item.status === capability[stage] &&
              (stage !== "observed" ||
                (item.runtime.version !== null &&
                  item.observedAt !== null &&
                  item.origin !== "instruction-transport")),
          )
        )
          context.addIssue({
            code: "custom",
            path: ["capabilities"],
            message: "Provider status lacks qualified evidence",
          });
      }
      if (!value.runtime && capability.diagnosticAvailable)
        context.addIssue({
          code: "custom",
          path: ["capabilities"],
          message: "Diagnostic lacks runtime binding",
        });
    }
  });
const waiting = z.enum(["permission", "long-running-tool", "intentional-polling"]).nullable();
export const ProgressAdvisorySchema = z.strictObject({
  id: z.string().min(1).max(512),
  ...binding,
  operation: z.string().min(1).max(200),
  reason: z.enum(["repeated-failure", "repeated-read-without-evidence"]),
  failureCode: code.nullable(),
  attempts: z.number().int().min(3).max(256),
  eventIds: z.array(z.string().min(1).max(1000)).min(3).max(256),
  firstObservedAt: timestamp,
  lastObservedAt: timestamp,
  state: z.enum(["active", "resolved", "stale"]),
  recovery: z.string().min(1).max(1000),
  advisory: z.literal(true),
});
export const ProgressSnapshotSchema = z
  .strictObject({
    scope: RunEvidenceScopeSchema,
    source: RunEvidenceSourceSchema,
    historySize: z.number().int().min(0).max(256),
    historyLimit: z.number().int().min(3).max(256),
    coverage: z.enum(["observed", "unknown"]),
    waiting,
    ended: z.boolean(),
    advisories: z.array(ProgressAdvisorySchema).max(20),
  })
  .superRefine((value, context) => {
    if (value.historySize > value.historyLimit)
      context.addIssue({
        code: "custom",
        path: ["historySize"],
        message: "History exceeds its bound",
      });
    for (const advisory of value.advisories) {
      if (
        !sameScope(advisory.scope, value.scope) ||
        (advisory.state === "active" && !sameSource(advisory.source, value.source))
      )
        context.addIssue({
          code: "custom",
          path: ["advisories"],
          message: "Progress evidence identity mismatch",
        });
      if (
        new Set(advisory.eventIds).size !== advisory.eventIds.length ||
        advisory.attempts !== advisory.eventIds.length
      )
        context.addIssue({
          code: "custom",
          path: ["advisories"],
          message: "Progress attempts require distinct event evidence",
        });
    }
  });
/** Parent agent-engineering owns union registration and optional capability rollout. */
export const AgentEngineeringRuntimeInputOptions = [
  z.strictObject({ action: z.literal("run.inspect") }),
  z.strictObject({ action: z.literal("provider.inspect") }),
  z.strictObject({
    action: z.literal("provider.diagnose"),
    capability: ProviderCapabilitySchema,
    expected: ProviderRuntimeIdentitySchema,
  }),
  z.strictObject({ action: z.literal("progress.inspect") }),
] as const;
export const AgentEngineeringRuntimeResultOptions = [
  z.strictObject({ action: z.literal("run.inspect"), record: RunEvidenceRecordSchema.nullable() }),
  z.strictObject({
    action: z.literal("provider.inspect"),
    report: ProviderConformanceReportSchema.nullable(),
  }),
  z.strictObject({
    action: z.literal("provider.diagnose"),
    report: ProviderConformanceReportSchema.nullable(),
  }),
  z.strictObject({
    action: z.literal("progress.inspect"),
    snapshot: ProgressSnapshotSchema.nullable(),
  }),
] as const;
export const AgentEngineeringRuntimeInputSchema = z.discriminatedUnion(
  "action",
  AgentEngineeringRuntimeInputOptions,
);
export const AgentEngineeringRuntimeResultSchema = z.discriminatedUnion(
  "action",
  AgentEngineeringRuntimeResultOptions,
);
export type AgentEngineeringRuntimeInput = z.infer<typeof AgentEngineeringRuntimeInputSchema>;
export type AgentEngineeringRuntimeResult = z.infer<typeof AgentEngineeringRuntimeResultSchema>;
export type RunEvidenceScope = z.infer<typeof RunEvidenceScopeSchema>;
export type RunEvidenceSource = z.infer<typeof RunEvidenceSourceSchema>;
export type RunEvidenceRecord = z.infer<typeof RunEvidenceRecordSchema>;
export type ProviderRuntimeIdentity = z.infer<typeof ProviderRuntimeIdentitySchema>;
export type ProviderCapability = z.infer<typeof ProviderCapabilitySchema>;
export type ProviderConformanceReport = z.infer<typeof ProviderConformanceReportSchema>;
export type ProgressSnapshot = z.infer<typeof ProgressSnapshotSchema>;
