import type { RunEvidenceScope, RunEvidenceSource } from "../run-evidence/index.js";
export type { RunEvidenceScope, RunEvidenceSource } from "../run-evidence/index.js";

interface ObservationBase {
  eventId: string;
  at: string;
  source: RunEvidenceSource;
}
export type ProgressObservation = ObservationBase &
  (
    | {
        kind: "operation";
        /** Opaque hashes supplied by the tool-result owner; never arguments or raw output. */
        operationKey: string;
        operation: string;
        activity: "read" | "write" | "build" | "poll" | "other";
        outcome: "failed" | "succeeded" | "no-new-evidence" | "unknown";
        failureCode: string | null;
        resultKey: string | null;
        /** A changed observation is useful evidence even when its command failed. */
        evidenceKey: string | null;
      }
    | { kind: "evidence"; evidenceKey: string }
    | { kind: "wait"; reason: "permission" | "long-running-tool" | "intentional-polling" | null }
    | { kind: "lifecycle"; state: "settled" | "canceled" }
  );
export interface ProgressAdvisory {
  id: string;
  scope: RunEvidenceScope;
  source: RunEvidenceSource;
  operation: string;
  reason: "repeated-failure" | "repeated-read-without-evidence";
  failureCode: string | null;
  attempts: number;
  eventIds: string[];
  firstObservedAt: string;
  lastObservedAt: string;
  state: "active" | "resolved" | "stale";
  recovery: string;
  advisory: true;
}
export interface ProgressSnapshot {
  scope: RunEvidenceScope;
  source: RunEvidenceSource;
  historySize: number;
  historyLimit: number;
  coverage: "observed" | "unknown";
  waiting: "permission" | "long-running-tool" | "intentional-polling" | null;
  ended: boolean;
  advisories: ProgressAdvisory[];
}
export interface ProgressObserverPorts {
  /** Native lifecycle identity check. Reading must not create a provider or resume work. */
  current(scope: RunEvidenceScope): boolean;
  changed?(scope: RunEvidenceScope): void;
}
