/** Host-owned identities. A matching repository remote is never a scope grant. */
export interface RunEvidenceScope {
  computerId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  runId: string;
}
export interface RunEvidenceSource {
  revision: string | null;
  policyRevision: string | null;
}
export type EvidenceFreshness = "current" | "stale" | "unknown" | "missing";
export interface EvidenceIdentity {
  agentId: string;
  provider: string;
  model: string | null;
  sessionId: string | null;
}
export interface RunEvidenceBinding {
  scope: RunEvidenceScope;
  source: RunEvidenceSource;
}
export interface RunFacts extends RunEvidenceBinding {
  requestId: string;
  /** Already authorized, bounded canonical request preview; never a generated summary. */
  request: string;
  producer: EvidenceIdentity;
  contextPlanId: string | null;
  startedAt: string | null;
  endedAt: string | null;
  settlement: "pending" | "running" | "waiting" | "settled" | "failed" | "canceled" | "unknown";
  goal: {
    id: string | null;
    authority: "native" | "managed" | "unknown";
    status: string | null;
  };
  blockers: RunEvidenceBlocker[];
}
export interface RunEvidenceBlocker {
  code: string;
  /** Safe existing-owner feedback, excluding tool output, secrets and unapproved paths. */
  message: string;
}
export interface RunCheckFacts extends RunEvidenceBinding {
  receiptId: string;
  producer: EvidenceIdentity;
  kind: "test" | "browser" | "lint" | "typecheck" | "build";
  label: string;
  status: "running" | "passed" | "failed" | "completed" | "unknown";
  /** Structured assertions from the existing test owner; exit zero alone sets false. */
  structured: boolean;
  observedAt: string | null;
  freshness: EvidenceFreshness;
}
export interface RunReviewFacts extends RunEvidenceBinding {
  receiptId: string;
  reviewer: EvidenceIdentity;
  outcome: "findings" | "no-findings" | "unknown";
  independence: "qualified" | "not-independent" | "unknown";
  observedAt: string | null;
  freshness: EvidenceFreshness;
}
export interface RunUsageFacts extends RunEvidenceBinding {
  accounting: "managed_request_deltas" | "provider_reported" | "native_unknown";
  reportedCostUsd: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  missingCoverage: boolean;
  observedAt: string | null;
}
export interface RunEvidenceRecord {
  version: 1;
  scope: RunEvidenceScope;
  currentSource: RunEvidenceSource;
  observedAt: string;
  run: (RunFacts & { freshness: EvidenceFreshness }) | null;
  checks: RunCheckFacts[];
  reviews: RunReviewFacts[];
  usage: RunUsageFacts | null;
  coverage: Record<"run" | "checks" | "review" | "usage", EvidenceFreshness>;
  blockers: RunEvidenceBlocker[];
}
export interface RunEvidencePorts {
  /** The current Session/project/grant owner, before lookup and after every await. */
  authorize(scope: RunEvidenceScope): Promise<boolean>;
  current(scope: RunEvidenceScope): boolean;
  source(scope: RunEvidenceScope): Promise<RunEvidenceSource>;
  run(scope: RunEvidenceScope): Promise<RunFacts | null>;
  checks(scope: RunEvidenceScope): Promise<readonly RunCheckFacts[]>;
  reviews(scope: RunEvidenceScope): Promise<readonly RunReviewFacts[]>;
  usage(scope: RunEvidenceScope): Promise<RunUsageFacts | null>;
  now?(): Date;
}
export class RunEvidenceError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "RunEvidenceError";
  }
}
