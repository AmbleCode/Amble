import { createHash } from "node:crypto";
import {
  SkillEffectivenessRequestSchema,
  SkillEffectivenessStateSchema,
  SkillObservationSchema,
  SkillVersionSchema,
  type SkillEffectivenessAccess,
  type SkillEffectivenessPorts,
  type SkillVersion,
  type SkillOutcomeView,
  type SkillOutcome,
  type SkillComparisonEvidence,
} from "./contracts.js";
import {
  SkillEffectivenessResultSchema,
  SkillComparisonPreviewSchema,
  type SkillEffectivenessInput,
  type SkillEffectivenessResult,
  type SkillComparisonPreview,
} from "@getpaseo/protocol/skill-effectiveness";
const same = (a: SkillVersion, b: SkillVersion) =>
  a.id === b.id && a.version === b.version && a.digest === b.digest;
function fail(code: string): never {
  throw new Error(`SKILL_EFFECTIVENESS_${code}`);
}

function responseVersions(result: SkillEffectivenessResult) {
  if (result.type === "comparison" || result.type === "comparison-preview")
    return [result.baseline, result.candidate];
  if (result.type === "recorded") return [result.outcome.skill];
  return result.outcomes.map((row) => row.skill);
}
function responseOutcomes(result: SkillEffectivenessResult): (SkillOutcome | SkillOutcomeView)[] {
  if (result.type === "recorded") return [result.outcome];
  if (result.type === "outcomes") return result.outcomes;
  return [];
}
function sameObservation(a: SkillOutcome["observation"], b: SkillOutcome["observation"]) {
  return a.runRevision === b.runRevision && a.sourceRevision === b.sourceRevision;
}
function assertObservationCurrent(
  row: SkillOutcome | SkillOutcomeView,
  source: unknown,
  resultType: SkillEffectivenessResult["type"],
) {
  const observed = SkillObservationSchema.safeParse(source);
  const historical =
    resultType === "outcomes" && "freshness" in row && row.freshness === "unavailable";
  if (!observed.success) {
    if (!historical || source !== null) fail("EVIDENCE_CHANGED");
    return;
  }
  if (historical) fail("EVIDENCE_CHANGED");
  if (resultType === "recorded" && !sameObservation(observed.data, row.observation))
    fail("EVIDENCE_CHANGED");
  if (
    resultType === "outcomes" &&
    "freshness" in row &&
    row.freshness !== (sameObservation(observed.data, row.observation) ? "current" : "stale")
  )
    fail("EVIDENCE_CHANGED");
}

function validateComparisonEvidence(
  evidence: SkillComparisonEvidence,
  request: Extract<SkillEffectivenessInput, { action: "compare" }>,
) {
  if (
    !evidence ||
    !same(SkillVersionSchema.parse(evidence.baseline), request.baseline) ||
    !same(SkillVersionSchema.parse(evidence.candidate), request.candidate) ||
    !evidence.freezeId ||
    evidence.freezeId.length > 200 ||
    !["fixed", "adaptive", "local-selector"].includes(evidence.candidateCondition)
  )
    fail("COMPARISON_CHANGED");
}
function validateComparisonReport(evidence: SkillComparisonEvidence) {
  const report = evidence.report;
  if (
    !report ||
    report.version !== 1 ||
    !report.claims ||
    report.claims.automaticProductionPromotion !== false ||
    report.claims.provenQualityGain !== false ||
    !report.summaries?.baseline ||
    !report.summaries[evidence.candidateCondition]
  )
    fail("COMPARISON_UNAVAILABLE");
}
function comparisonResult(
  evidence: SkillComparisonEvidence,
  request: Extract<SkillEffectivenessInput, { action: "compare" }>,
  preview: SkillComparisonPreview,
) {
  validateComparisonEvidence(evidence, request);
  const report = evidence.report;
  validateComparisonReport(evidence);
  const cases = report.cases.filter((row) => row.phase === "evaluation");
  const baselineCases = cases.filter((row) => row.condition === "baseline");
  const candidateCases = cases.filter((row) => row.condition === evidence.candidateCondition);
  const key = (row: (typeof cases)[number]) =>
    JSON.stringify([row.taskId, row.snapshotHash, row.repeat]);
  const pairs = baselineCases.filter((row) =>
    candidateCases.some((other) => key(row) === key(other)),
  ).length;
  return {
    type: "comparison" as const,
    reviewedPreview: preview,
    baseline: request.baseline,
    candidate: request.candidate,
    freezeId: evidence.freezeId,
    benchmark: report.benchmark,
    identity: report.identity,
    status: report.status,
    accountingComplete: report.accountingComplete,
    selectionLocked: report.selectionLocked,
    evaluationOpened: report.evaluationOpened,
    pairedHeldOutCases: pairs,
    baselineSummary: report.summaries.baseline,
    candidateSummary: report.summaries[evidence.candidateCondition],
    difference: report.pairedVsBaseline[evidence.candidateCondition],
    failures: cases.filter((row) => row.execution.outcome !== "completed").length,
    totalUsage: report.totals,
    automaticPublication: false as const,
    provenQualityGain: false as const,
    limits: report.limits,
  };
}

export class SkillEffectivenessService {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly responseProofs = new WeakMap<
    object,
    { fingerprint: string; signal?: AbortSignal; publications: (() => boolean)[] }
  >();
  constructor(private readonly ports: SkillEffectivenessPorts) {}
  async assertResponseCurrent(access: SkillEffectivenessAccess, raw: unknown) {
    if (!(await access.authorize())) fail("DENIED");
    if (!raw || typeof raw !== "object") fail("INVALID");
    this.responseProofs.delete(raw);
    const fingerprint = JSON.stringify(raw);
    const result = SkillEffectivenessResultSchema.parse(raw);
    if (
      result.type === "comparison" &&
      (!same(result.baseline, result.reviewedPreview.baseline) ||
        !same(result.candidate, result.reviewedPreview.candidate))
    )
      fail("COMPARISON_CHANGED");
    if (result.type === "comparison-preview" || result.type === "comparison") {
      if (!this.ports.assertPreviewCurrent) fail("COMPARISON_UNAVAILABLE");
      await this.ports.assertPreviewCurrent(
        access,
        result.type === "comparison" ? result.reviewedPreview : result,
      );
    }
    await this.assertPublicationsCurrent(access, result);
    const rows = responseOutcomes(result);
    for (const row of rows) {
      if (row.projectId !== access.projectId) fail("DENIED");
      const source = await this.ports.observeRun(access, row.observation.runId, row.skill);
      if (!(await access.authorize())) fail("DENIED");
      assertObservationCurrent(row, source, result.type);
    }
    // Observation reads can await while an immutable publication is withdrawn.
    await this.assertPublicationsCurrent(access, result);
    const publications = await this.capturePublicationsCurrent(access, result);
    if (!(await access.authorize()) || access.signal?.aborted) fail("DENIED");
    if (JSON.stringify(raw) !== fingerprint || !publications.every((current) => current()))
      fail("PUBLICATION_UNAVAILABLE");
    this.responseProofs.set(raw, { fingerprint, signal: access.signal, publications });
  }
  responseCurrent(result: unknown) {
    if (!result || typeof result !== "object") return false;
    const proof = this.responseProofs.get(result);
    try {
      return (
        !!proof &&
        !proof.signal?.aborted &&
        JSON.stringify(result) === proof.fingerprint &&
        proof.publications.every((current) => current())
      );
    } catch {
      return false;
    }
  }
  private async capturePublicationsCurrent(
    access: SkillEffectivenessAccess,
    result: SkillEffectivenessResult,
  ) {
    const proofs: (() => boolean)[] = [];
    for (const version of responseVersions(result)) {
      const withdrawn =
        result.type === "outcomes" &&
        result.outcomes.some((row) => same(row.skill, version) && row.withdrawn);
      proofs.push(await this.publicationProof(access, version, withdrawn));
    }
    return proofs;
  }
  private async publicationProof(
    access: SkillEffectivenessAccess,
    version: SkillVersion,
    withdrawn: boolean,
  ) {
    if (!this.ports.capturePublicationCurrent) fail("PUBLICATION_UNAVAILABLE");
    const proof = await this.ports.capturePublicationCurrent(access, version, withdrawn);
    if (!(await access.authorize())) fail("DENIED");
    if (!proof || !proof()) fail("PUBLICATION_UNAVAILABLE");
    return proof;
  }
  private async assertPublicationsCurrent(
    access: SkillEffectivenessAccess,
    result: SkillEffectivenessResult,
  ) {
    const versions = responseVersions(result);
    for (const version of versions) {
      const publication = await this.ports.readPublication(access, version);
      if (!(await access.authorize())) fail("DENIED");
      if (
        !publication ||
        !same(publication, version) ||
        (result.type !== "outcomes" && publication.withdrawn)
      )
        fail("PUBLICATION_UNAVAILABLE");
      if (
        result.type === "outcomes" &&
        result.outcomes.some(
          (row) => same(row.skill, version) && row.withdrawn !== publication.withdrawn,
        )
      )
        fail("PUBLICATION_UNAVAILABLE");
    }
  }

  execute(access: SkillEffectivenessAccess, input: unknown) {
    const operation = this.tail.then(() => this.apply(access, input));
    this.tail = operation.catch(() => undefined);
    return operation;
  }
  private async apply(access: SkillEffectivenessAccess, input: unknown) {
    const current = async () => {
      if (!access?.projectId || !(await access.authorize())) fail("DENIED");
    };
    await current(); // Authenticate before parsing and persisted metadata reads.
    const parsed = SkillEffectivenessRequestSchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const actionRequest = parsed.data;
    const publication = async (version: SkillVersion) => {
      const row = await this.ports.readPublication(access, version);
      await current();
      if (!row || !same(row, version)) fail("PUBLICATION_UNAVAILABLE");
      return row;
    };
    const compare = async (
      request: Extract<SkillEffectivenessInput, { action: "compare" | "previewComparison" }>,
    ) => {
      if (!this.ports.previewComparison) fail("COMPARISON_UNAVAILABLE");
      if (same(request.baseline, request.candidate)) fail("INVALID");
      const baseline = await publication(request.baseline);
      const candidate = await publication(request.candidate);
      if (baseline.withdrawn || candidate.withdrawn) fail("PUBLICATION_WITHDRAWN");
      const baselineCurrent = await this.publicationProof(access, request.baseline, false);
      const candidateCurrent = await this.publicationProof(access, request.candidate, false);
      const preview = SkillComparisonPreviewSchema.parse(
        await this.ports.previewComparison(
          access,
          request.baseline,
          request.candidate,
          request.evaluationAgentId,
        ),
      );
      await current();
      if (
        !same(preview.baseline, request.baseline) ||
        !same(preview.candidate, request.candidate) ||
        preview.source.agentId !== request.evaluationAgentId
      )
        fail("COMPARISON_CHANGED");
      if (request.action === "previewComparison") return preview;
      if (!this.ports.compareVersions) fail("COMPARISON_UNAVAILABLE");
      if (preview.previewId !== request.expectedPreviewId) fail("COMPARISON_CHANGED");
      if (!baselineCurrent() || !candidateCurrent()) fail("PUBLICATION_UNAVAILABLE");
      // This invokes the existing evaluator entry only, not arbitrary skill code.
      const evidence = await this.ports.compareVersions(
        access,
        request.baseline,
        request.candidate,
        {
          evaluationAgentId: request.evaluationAgentId,
          expectedPreviewId: request.expectedPreviewId,
        },
      );
      await current();
      if (
        (await publication(request.baseline)).withdrawn ||
        (await publication(request.candidate)).withdrawn
      )
        fail("PUBLICATION_WITHDRAWN");
      return comparisonResult(evidence, request, preview);
    };
    if (actionRequest.action === "compare" || actionRequest.action === "previewComparison")
      return compare(actionRequest);
    const raw = await this.ports.load(access.projectId);
    await current();
    const loaded = SkillEffectivenessStateSchema.safeParse(
      raw ?? { version: 1, revision: 0, outcomes: [] },
    );
    if (!loaded.success || Buffer.byteLength(JSON.stringify(raw ?? {})) > 2 * 1024 * 1024)
      fail("UNAVAILABLE");
    const state = loaded.data;
    if (
      state.outcomes.some((row) => row.projectId !== access.projectId) ||
      new Set(state.outcomes.map((row) => row.id)).size !== state.outcomes.length
    )
      fail("UNAVAILABLE");
    const record = async (request: Extract<SkillEffectivenessInput, { action: "record" }>) => {
      const skill = await publication(request.skill);
      if (skill.withdrawn) fail("PUBLICATION_WITHDRAWN");
      const publicationCurrent = await this.publicationProof(access, request.skill, false);
      const observed = SkillObservationSchema.safeParse(
        await this.ports.observeRun(access, request.runId, request.skill),
      );
      await current();
      if (!observed.success || observed.data.runId !== request.runId) fail("EVIDENCE_UNAVAILABLE");
      const observation = observed.data;
      if ((await publication(request.skill)).withdrawn) fail("PUBLICATION_WITHDRAWN");
      const id = createHash("sha256")
        .update(JSON.stringify([access.projectId, request.runId, request.skill]))
        .digest("hex");
      const existing = state.outcomes.find((row) => row.id === id);
      // A run revision may add loaded/use/check receipts; publication/run identities never change.
      const row = {
        id,
        projectId: access.projectId,
        skill: request.skill,
        observation,
        recordedAt:
          existing?.recordedAt ?? new Date(this.ports.now?.() ?? Date.now()).toISOString(),
      };
      const outcomes = existing
        ? state.outcomes.map((item) => (item.id === id ? row : item))
        : [...state.outcomes, row];
      if (outcomes.length > 512 || Buffer.byteLength(JSON.stringify(outcomes)) > 2 * 1024 * 1024)
        fail("LIMIT");
      await current();
      if (!publicationCurrent()) fail("PUBLICATION_UNAVAILABLE");
      await this.ports.save(
        access.projectId,
        { version: 1, revision: state.revision + 1, outcomes },
        state.revision,
      );
      await current();
      return { type: "recorded" as const, outcome: row };
    };
    if (actionRequest.action === "record") return record(actionRequest);
    const list = async () => {
      const outcomes: SkillOutcomeView[] = [];
      for (const row of state.outcomes) {
        let skill;
        let observed;
        let historicalUnavailable = false;
        try {
          skill = await this.ports.readPublication(access, row.skill);
          const source = await this.ports.observeRun(access, row.observation.runId, row.skill);
          historicalUnavailable = source === null;
          observed = SkillObservationSchema.safeParse(source);
        } catch {
          await current();
          continue;
        } // No metadata about no-longer-readable publications/runs.
        await current();
        if (!skill || !same(skill, row.skill)) continue;
        if (historicalUnavailable) {
          // Owner-authorized project sidecar retains a bounded historical summary, never a fresh run claim.
          outcomes.push({ ...row, withdrawn: skill.withdrawn, freshness: "unavailable" });
          continue;
        }
        if (!observed.success) continue;
        outcomes.push({
          ...row,
          withdrawn: skill.withdrawn,
          freshness:
            observed.data.runRevision === row.observation.runRevision &&
            observed.data.sourceRevision === row.observation.sourceRevision
              ? "current"
              : "stale",
        });
      }
      await current();
      const result = { type: "outcomes" as const, outcomes };
      await this.capturePublicationsCurrent(access, result);
      return result;
    };
    return list();
  }
}
