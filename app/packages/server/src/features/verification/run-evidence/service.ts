import {
  RunEvidenceError,
  type EvidenceFreshness,
  type RunEvidenceBinding,
  type RunEvidencePorts,
  type RunEvidenceRecord,
  type RunEvidenceScope,
  type RunEvidenceSource,
  type RunFacts,
  type RunCheckFacts,
  type RunReviewFacts,
  type RunUsageFacts,
} from "./contracts.js";

const scopeKeys = ["computerId", "projectId", "workspaceId", "agentId", "runId"] as const;
export function sameRunScope(left: RunEvidenceScope, right: RunEvidenceScope): boolean {
  return scopeKeys.every((key) => left[key] === right[key]);
}
export function sameEvidenceSource(left: RunEvidenceSource, right: RunEvidenceSource): boolean {
  return left.revision === right.revision && left.policyRevision === right.policyRevision;
}
export function evidenceFreshness(
  source: RunEvidenceSource,
  current: RunEvidenceSource,
  reported: EvidenceFreshness = "current",
): EvidenceFreshness {
  if (reported === "stale") return "stale";
  if (
    (source.revision !== null &&
      current.revision !== null &&
      source.revision !== current.revision) ||
    (source.policyRevision !== null &&
      current.policyRevision !== null &&
      source.policyRevision !== current.policyRevision)
  )
    return "stale";
  if (
    reported === "unknown" ||
    reported === "missing" ||
    source.revision === null ||
    current.revision === null ||
    source.policyRevision === null ||
    current.policyRevision === null
  )
    return "unknown";
  return "current";
}
function aggregate(values: EvidenceFreshness[]): EvidenceFreshness {
  if (values.length === 0) return "missing";
  if (values.includes("stale")) return "stale";
  if (values.some((value) => value !== "current")) return "unknown";
  return "current";
}
type OwnerResults = readonly [
  PromiseSettledResult<RunFacts | null>,
  PromiseSettledResult<readonly RunCheckFacts[]>,
  PromiseSettledResult<readonly RunReviewFacts[]>,
  PromiseSettledResult<RunUsageFacts | null>,
];
function qualifyCheck(item: RunCheckFacts, source: RunEvidenceSource): RunCheckFacts {
  const check = structuredClone(item);
  // A process-only test receipt cannot be represented as assertion success.
  if (
    (item.kind === "test" || item.kind === "browser") &&
    !item.structured &&
    item.status === "passed"
  )
    check.status = "completed";
  check.freshness = evidenceFreshness(item.source, source, item.freshness);
  return check;
}
function qualifyReview(
  item: RunReviewFacts,
  run: RunFacts | null,
  source: RunEvidenceSource,
): RunReviewFacts {
  const review = structuredClone(item);
  if (
    run &&
    (item.reviewer.agentId === run.producer.agentId ||
      (item.reviewer.sessionId !== null &&
        item.reviewer.sessionId === run.producer.sessionId &&
        item.reviewer.provider === run.producer.provider))
  )
    review.independence = "not-independent";
  review.freshness = evidenceFreshness(item.source, source, item.freshness);
  return review;
}
function qualifyUsage(usage: RunUsageFacts | null): RunUsageFacts | null {
  if (!usage) return null;
  const copy = structuredClone(usage);
  for (const key of ["reportedCostUsd", "inputTokens", "outputTokens"] as const) {
    const value = copy[key];
    if (value === null || !Number.isFinite(value) || value < 0) {
      copy[key] = null;
      copy.missingCoverage = true;
    }
  }
  if (copy.accounting === "native_unknown") copy.missingCoverage = true;
  return copy;
}
function usageCoverage(result: OwnerResults[3], record: RunEvidenceRecord): EvidenceFreshness {
  if (result.status === "rejected") return "unknown";
  if (!record.usage) return "missing";
  return evidenceFreshness(
    record.usage.source,
    record.currentSource,
    record.usage.missingCoverage ? "unknown" : "current",
  );
}
function appendBlockers(record: RunEvidenceRecord) {
  const names: Record<string, string> = {
    run: "Run state",
    checks: "Check evidence",
    review: "Review evidence",
    usage: "Usage coverage",
  };
  for (const [section, status] of Object.entries(record.coverage)) {
    if (status !== "current")
      record.blockers.push({
        code: `RUN_EVIDENCE_${section.toUpperCase()}_${status.toUpperCase()}`,
        message: `${names[section]} is ${status}.`,
      });
  }
  for (const check of record.checks)
    if (check.status === "failed")
      record.blockers.push({
        code: "RUN_EVIDENCE_CHECK_FAILED",
        message: `Check failed: ${check.label}.`,
      });
  for (const review of record.reviews) {
    if (review.outcome === "findings")
      record.blockers.push({
        code: "RUN_EVIDENCE_REVIEW_FINDINGS",
        message: "Review has findings to address.",
      });
    if (review.independence === "not-independent")
      record.blockers.push({
        code: "RUN_EVIDENCE_REVIEW_NOT_INDEPENDENT",
        message: "Review is not independent of the producer.",
      });
  }
}
function projectRecord(
  scope: RunEvidenceScope,
  currentSource: RunEvidenceSource,
  observedAt: string,
  results: OwnerResults,
): RunEvidenceRecord {
  const [runResult, checkResult, reviewResult, usageResult] = results;
  const run = runResult.status === "fulfilled" ? runResult.value : null;
  const checks = checkResult.status === "fulfilled" ? checkResult.value : [];
  const reviews = reviewResult.status === "fulfilled" ? reviewResult.value : [];
  const usage = usageResult.status === "fulfilled" ? usageResult.value : null;
  const record: RunEvidenceRecord = {
    version: 1,
    scope,
    currentSource,
    observedAt,
    run: run
      ? { ...structuredClone(run), freshness: evidenceFreshness(run.source, currentSource) }
      : null,
    checks: checks.map((item) => qualifyCheck(item, currentSource)),
    reviews: reviews.map((item) => qualifyReview(item, run, currentSource)),
    usage: qualifyUsage(usage),
    coverage: { run: "missing", checks: "missing", review: "missing", usage: "missing" },
    blockers: run ? structuredClone(run.blockers) : [],
  };
  record.coverage = {
    run: runResult.status === "rejected" ? "unknown" : (record.run?.freshness ?? "missing"),
    checks:
      checkResult.status === "rejected"
        ? "unknown"
        : aggregate(record.checks.map((item) => item.freshness)),
    review:
      reviewResult.status === "rejected"
        ? "unknown"
        : aggregate(record.reviews.map((item) => item.freshness)),
    usage: usageCoverage(usageResult, record),
  };
  appendBlockers(record);
  return record;
}
/** Read-through composition only. No durable run, goal, approval or check lifecycle. */
export function createRunEvidenceService(ports: RunEvidencePorts) {
  let disposed = false;
  const proofs = new WeakMap<
    RunEvidenceRecord,
    { scope: RunEvidenceScope; source: RunEvidenceSource }
  >();
  const guard = (scope: RunEvidenceScope) => {
    if (disposed || !ports.current(scope))
      throw new RunEvidenceError("RUN_EVIDENCE_ACCESS_CHANGED");
  };
  const authorize = async (scope: RunEvidenceScope) => {
    guard(scope);
    let allowed: boolean;
    try {
      allowed = await ports.authorize(scope);
    } catch {
      throw new RunEvidenceError("RUN_EVIDENCE_AUTHORIZATION_UNAVAILABLE");
    }
    if (!allowed) throw new RunEvidenceError("RUN_EVIDENCE_DENIED");
    guard(scope);
  };
  const readSource = async (scope: RunEvidenceScope) => {
    try {
      return { ...(await ports.source(scope)) };
    } catch {
      throw new RunEvidenceError("RUN_EVIDENCE_SOURCE_UNAVAILABLE");
    }
  };
  const bound = (scope: RunEvidenceScope, value: RunEvidenceBinding) => {
    if (!sameRunScope(scope, value.scope)) throw new RunEvidenceError("RUN_EVIDENCE_SCOPE_CHANGED");
  };
  return {
    async load(request: RunEvidenceScope): Promise<RunEvidenceRecord> {
      const scope = { ...request };
      if (
        scopeKeys.some(
          (key) =>
            typeof scope[key] !== "string" || scope[key].length < 1 || scope[key].length > 256,
        )
      )
        throw new RunEvidenceError("RUN_EVIDENCE_INVALID_SCOPE");
      await authorize(scope);
      const source = await readSource(scope);
      await authorize(scope);
      // Each owner fails independently, while the final grant/source fence remains fail closed.
      const results = await Promise.allSettled([
        ports.run(scope),
        ports.checks(scope),
        ports.reviews(scope),
        ports.usage(scope),
      ] as const);
      await authorize(scope);
      const currentSource = await readSource(scope);
      await authorize(scope);
      if (!sameEvidenceSource(source, currentSource))
        throw new RunEvidenceError("RUN_EVIDENCE_SOURCE_CHANGED");
      const [runResult, checkResult, reviewResult, usageResult] = results;
      const run = runResult.status === "fulfilled" ? runResult.value : null;
      const checks = checkResult.status === "fulfilled" ? checkResult.value : [];
      const reviews = reviewResult.status === "fulfilled" ? reviewResult.value : [];
      const usage = usageResult.status === "fulfilled" ? usageResult.value : null;
      if (run) bound(scope, run);
      if (usage) bound(scope, usage);
      for (const item of [...checks, ...reviews]) bound(scope, item);
      if (checks.length > 200 || reviews.length > 200)
        throw new RunEvidenceError("RUN_EVIDENCE_LIMIT_EXCEEDED");
      const record = projectRecord(
        scope,
        currentSource,
        (ports.now?.() ?? new Date()).toISOString(),
        results,
      );
      proofs.set(record, { scope: { ...scope }, source: { ...currentSource } });
      return record;
    },
    /** Call after asynchronous composition and immediately before the existing outgoing gate. */
    async assertResponseCurrent(record: RunEvidenceRecord) {
      const proof = proofs.get(record);
      if (
        !proof ||
        !sameRunScope(record.scope, proof.scope) ||
        !sameEvidenceSource(record.currentSource, proof.source)
      )
        throw new RunEvidenceError("RUN_EVIDENCE_UNBOUND_RESULT");
      await authorize(proof.scope);
      const source = await readSource(proof.scope);
      await authorize(proof.scope);
      if (!sameEvidenceSource(source, proof.source))
        throw new RunEvidenceError("RUN_EVIDENCE_SOURCE_CHANGED");
    },
    dispose() {
      disposed = true;
    },
  };
}
