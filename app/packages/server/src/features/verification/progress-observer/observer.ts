import { sameEvidenceSource, sameRunScope } from "../run-evidence/index.js";
import type {
  ProgressObservation,
  ProgressObserverPorts,
  ProgressSnapshot,
  RunEvidenceScope,
  RunEvidenceSource,
} from "./contracts.js";

interface Entry {
  snapshot: ProgressSnapshot;
  history: ProgressObservation[];
  seen: Set<string>;
  sequence: number;
}
type Operation = Extract<ProgressObservation, { kind: "operation" }>;
function qualifiesForAdvisory(entry: Entry, event: Operation) {
  if (entry.snapshot.waiting || entry.snapshot.coverage !== "observed" || event.activity === "poll")
    return false;
  if (
    event.outcome !== "failed" &&
    !(event.outcome === "no-new-evidence" && event.activity === "read")
  )
    return false;
  return event.resultKey !== null && !(event.outcome === "failed" && event.failureCode === null);
}
function repeatedAttempts(history: ProgressObservation[], event: Operation): Operation[] {
  const attempts: Operation[] = [];
  for (let index = history.length - 1; index >= 0; index--) {
    const previous = history[index]!;
    if (previous.kind === "wait" || previous.kind === "lifecycle") break;
    if (previous.kind === "evidence") {
      if (event.evidenceKey === null || previous.evidenceKey !== event.evidenceKey) break;
      continue;
    }
    if (previous.kind !== "operation") continue;
    // New observed evidence, changed outputs and successful work end the episode.
    if (previous.evidenceKey !== null && previous.evidenceKey !== event.evidenceKey) break;
    if (previous.operationKey !== event.operationKey) continue;
    if (
      previous.outcome !== event.outcome ||
      previous.resultKey !== event.resultKey ||
      previous.failureCode !== event.failureCode
    )
      break;
    attempts.unshift(previous);
  }
  return attempts;
}
/** Advisory evidence only: no timers, budget mutation, pause, retry or cancellation. */
export class ProgressObserver {
  private entries = new Map<string, Entry>();
  private disposed = false;
  private readonly historyLimit: number;
  private readonly threshold: number;
  constructor(
    private readonly ports: ProgressObserverPorts,
    options: { historyLimit?: number; threshold?: number } = {},
  ) {
    this.historyLimit = Number.isFinite(options.historyLimit)
      ? Math.max(3, Math.min(256, Math.floor(options.historyLimit!)))
      : 64;
    this.threshold = Number.isFinite(options.threshold)
      ? Math.max(3, Math.min(this.historyLimit, Math.floor(options.threshold!)))
      : 3;
  }
  private key(scope: RunEvidenceScope) {
    return JSON.stringify([
      scope.computerId,
      scope.projectId,
      scope.workspaceId,
      scope.agentId,
      scope.runId,
    ]);
  }
  begin(scope: RunEvidenceScope, source: RunEvidenceSource) {
    if (this.disposed || !this.ports.current(scope)) return;
    const key = this.key(scope);
    if (this.entries.has(key)) return;
    // Keep only bounded host memory; discarded history is unavailable, never reconstructed.
    if (this.entries.size >= 128) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, {
      history: [],
      seen: new Set(),
      sequence: 0,
      snapshot: {
        scope: { ...scope },
        source: { ...source },
        historySize: 0,
        historyLimit: this.historyLimit,
        coverage: "unknown",
        waiting: null,
        ended: false,
        advisories: [],
      },
    });
  }
  updateSource(scope: RunEvidenceScope, source: RunEvidenceSource) {
    const entry = this.entry(scope);
    if (!entry || sameEvidenceSource(entry.snapshot.source, source)) return;
    for (const warning of entry.snapshot.advisories) warning.state = "stale";
    entry.snapshot.source = { ...source };
    entry.snapshot.coverage = "unknown";
    entry.snapshot.historySize = 0;
    entry.history = [];
    entry.seen.clear();
    this.ports.changed?.(scope);
  }
  private entry(scope: RunEvidenceScope): Entry | undefined {
    if (this.disposed) return;
    const key = this.key(scope),
      entry = this.entries.get(key);
    if (!entry || !sameRunScope(entry.snapshot.scope, scope)) return;
    if (!this.ports.current(scope)) {
      this.entries.delete(key);
      return;
    }
    return entry;
  }
  observe(scope: RunEvidenceScope, observation: ProgressObservation) {
    const entry = this.entry(scope);
    if (
      !entry ||
      entry.snapshot.ended ||
      !sameEvidenceSource(entry.snapshot.source, observation.source) ||
      entry.seen.has(observation.eventId)
    )
      return;
    const event = structuredClone(observation);
    entry.seen.add(event.eventId);
    entry.history.push(event);
    while (entry.history.length > this.historyLimit) {
      const removed = entry.history.shift()!;
      entry.seen.delete(removed.eventId);
    }
    entry.snapshot.historySize = entry.history.length;
    entry.snapshot.coverage =
      event.source.revision !== null && event.source.policyRevision !== null
        ? "observed"
        : "unknown";
    if (event.kind === "lifecycle") {
      entry.snapshot.ended = true;
      entry.snapshot.waiting = null;
      this.resolve(entry);
    } else if (event.kind === "wait") {
      entry.snapshot.waiting = event.reason;
      // A wait breaks an ineffective-retry episode. It never proves a stalled tool.
      this.resolve(entry);
    } else if (event.kind === "evidence") {
      const previous = entry.history.slice(0, -1).findLast((item) => item.kind === "evidence");
      if (!previous || previous.kind !== "evidence" || previous.evidenceKey !== event.evidenceKey)
        this.resolve(entry);
    } else if (event.kind === "operation") {
      this.observeOperation(entry, event);
    }
    this.ports.changed?.(scope);
  }
  private observeOperation(entry: Entry, event: Operation) {
    const previous = entry.history
      .slice(0, -1)
      .findLast((item) => item.kind === "operation" && item.operationKey === event.operationKey);
    if (
      previous?.kind === "operation" &&
      ((event.resultKey !== null && previous.resultKey !== event.resultKey) ||
        (event.evidenceKey !== null && previous.evidenceKey !== event.evidenceKey))
    )
      this.resolve(entry, event.operationKey);
    if (event.outcome === "succeeded") this.resolve(entry, event.operationKey);
    this.detect(entry, event);
  }
  private resolve(entry: Entry, operationKey?: string) {
    for (const warning of entry.snapshot.advisories) {
      if (warning.state !== "active") continue;
      if (
        !operationKey ||
        entry.history.some(
          (event) =>
            event.kind === "operation" &&
            event.operationKey === operationKey &&
            warning.eventIds.includes(event.eventId),
        )
      )
        warning.state = "resolved";
    }
  }
  private detect(entry: Entry, event: Operation) {
    if (!qualifiesForAdvisory(entry, event)) return;
    const attempts = repeatedAttempts(entry.history, event);
    if (attempts.length < this.threshold) return;
    const first = attempts[0]!;
    let warning = entry.snapshot.advisories.find(
      (item) => item.state === "active" && item.eventIds.includes(first.eventId),
    );
    if (!warning) {
      warning = {
        id: `${entry.snapshot.scope.runId}:advisory-${++entry.sequence}`,
        scope: { ...entry.snapshot.scope },
        source: { ...entry.snapshot.source },
        operation: event.operation,
        reason: event.outcome === "failed" ? "repeated-failure" : "repeated-read-without-evidence",
        failureCode: event.failureCode,
        attempts: attempts.length,
        eventIds: [],
        firstObservedAt: first.at,
        lastObservedAt: event.at,
        state: "active",
        advisory: true,
        recovery:
          event.outcome === "failed"
            ? "Inspect the known failure and change the approach before retrying."
            : "Identify the missing evidence and refine the next read.",
      };
      entry.snapshot.advisories.push(warning);
      if (entry.snapshot.advisories.length > 20) entry.snapshot.advisories.shift();
    }
    warning.attempts = attempts.length;
    warning.eventIds = attempts.map((attempt) => attempt.eventId);
    warning.lastObservedAt = event.at;
  }
  snapshot(scope: RunEvidenceScope): ProgressSnapshot | null {
    const entry = this.entry(scope);
    return entry ? structuredClone(entry.snapshot) : null;
  }
  clear(scope: RunEvidenceScope) {
    this.entries.delete(this.key(scope));
  }
  dispose() {
    this.disposed = true;
    this.entries.clear();
  }
}
