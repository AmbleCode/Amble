export { HarnessEvidenceAdaptation, abortableExperimentCompletion } from "./adaptation.js";
export { BASELINE_PROFILE, assembleEvidence, parseProfile } from "./profiles.js";
export type { EvidenceProfile, EvidenceSource } from "./profiles.js";

/** Host-private admission. Never accept this binding from a provider or wire payload. */
export interface HarnessExperimentBinding {
  readonly version: 1;
  /** Missing preserves the original adaptive workflow for existing callers. */
  readonly harness?: "adaptive" | "harness2";
  /** Host aborts this lifetime on opt-out or loss of the admitting authority. */
  readonly signal: AbortSignal;
  assertCurrent(): void | Promise<void>;
  /** Metadata only: no source, prompts, paths, credentials or model reasoning. */
  report(report: HarnessRuntimeReport): void | Promise<void>;
  /** Idempotently release host-owned admission bookkeeping, including after revocation. */
  finalize?(): void | Promise<void>;
}

export interface HarnessRuntimeReport {
  version: 1;
  outcome: "selected" | "baseline" | "ineligible" | "interrupted" | "failed";
  diagnosticCode: string;
  provider: string;
  model: string;
  selectionBasis: "source-coverage-surrogate-v1";
  taskQuality: "not-measured";
  sourceSnapshot: "current-turn-observed-reads";
  inputRevision: string | null;
  sourceCount: number;
  sourceBytes: number;
  baselineCoverage: number;
  baselineTermCoverage: number;
  selectedCoverage: number;
  selectedTermCoverage: number;
  selectedProfile: import("./profiles.js").EvidenceProfile;
  rounds: Array<{
    candidate: number;
    parent: number | null;
    result: "invalid" | "no-improvement" | "selected";
    coverage: number | null;
    termCoverage: number | null;
  }>;
  extraCalls: number;
  elapsedMs: number;
  /** Null if any attempted proposer completion lacks a valid measurement. */
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number | null;
}
