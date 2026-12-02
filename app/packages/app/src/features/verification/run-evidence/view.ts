import type { EvidenceViewScope } from "./model";
export type EvidenceViewFreshness = "current" | "stale" | "unknown" | "missing";
export interface RunEvidenceViewRecord {
  scope: EvidenceViewScope;
  currentSource: { revision: string | null; policyRevision: string | null };
  observedAt: string;
  run: {
    requestId: string;
    request: string;
    producer: { agentId: string; provider: string; model: string | null; sessionId: string | null };
    contextPlanId: string | null;
    settlement: string;
    goal: { id: string | null; authority: string; status: string | null };
    freshness: EvidenceViewFreshness;
  } | null;
  checks: Array<{
    receiptId: string;
    label: string;
    kind: string;
    status: string;
    structured: boolean;
    freshness: EvidenceViewFreshness;
  }>;
  reviews: Array<{
    receiptId: string;
    reviewer: { agentId: string; provider: string; model: string | null; sessionId: string | null };
    outcome: string;
    independence: string;
    freshness: EvidenceViewFreshness;
  }>;
  usage: {
    accounting: string;
    reportedCostUsd: number | null;
    inputTokens: number | null;
    outputTokens: number | null;
    missingCoverage: boolean;
  } | null;
  coverage: Record<"run" | "checks" | "review" | "usage", EvidenceViewFreshness>;
  blockers: Array<{ code: string; message: string }>;
}
