import { createHash } from "node:crypto";
import type { HarnessExperimentBinding, HarnessRuntimeReport } from "./index.js";
import { improvesEvidence as improves, selectHarness2Profile } from "./harness2.js";
import {
  BASELINE_PROFILE,
  MAX_SOURCES,
  assembleEvidence,
  parseProfile,
  sourceFromRead,
  type EvidenceProfile,
  type EvidenceSource,
} from "./profiles.js";

interface ProposalResult {
  text: string;
  toolCalls?: unknown[];
  usage?: { inputTokens?: number; outputTokens?: number };
  costUsd?: number;
}
type EvidencePacket = ReturnType<typeof assembleEvidence>;
type Propose = (prompt: string, signal: AbortSignal) => Promise<ProposalResult>;

/** Release the owning turn even when an injected inference port ignores abort. */
export async function abortableExperimentCompletion<T>(
  pending: Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const abort = () => reject(new DOMException("Adaptive workflows stopped.", "AbortError"));
    // Install both handlers even for a pre-aborted signal: credential refresh
    // may reject the already-started request after the abort wins this race.
    pending.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener("abort", abort, { once: true });
  });
}

export class HarnessEvidenceAdaptation {
  private readonly sources: EvidenceSource[] = [];
  private selected: EvidenceProfile = BASELINE_PROFILE;
  private attempted = false;
  private eligible = true;
  private readonly startedAt = Date.now();
  private readonly receipt: HarnessRuntimeReport;
  private readonly terms: string[];

  constructor(
    private readonly binding: HarnessExperimentBinding,
    provider: string,
    model: string,
    private readonly turnSignal: AbortSignal,
    taskText = "",
  ) {
    this.receipt = {
      version: 1,
      outcome: "ineligible",
      diagnosticCode: "HARNESS_NO_ELIGIBLE_EVIDENCE",
      provider: provider.slice(0, 128),
      model: model.slice(0, 256),
      selectionBasis: "source-coverage-surrogate-v1",
      taskQuality: "not-measured",
      sourceSnapshot: "current-turn-observed-reads",
      inputRevision: null,
      sourceCount: 0,
      sourceBytes: 0,
      baselineCoverage: 0,
      baselineTermCoverage: 0,
      selectedCoverage: 0,
      selectedTermCoverage: 0,
      selectedProfile: this.selected,
      rounds: [],
      extraCalls: 0,
      elapsedMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
    const stop = new Set([
      "this",
      "that",
      "with",
      "from",
      "where",
      "what",
      "which",
      "does",
      "have",
      "find",
      "read",
      "file",
      "files",
      "source",
      "show",
      "explain",
      "please",
      "question",
      "repository",
    ]);
    this.terms = [
      ...new Set(
        (taskText.slice(0, 8192).match(/[A-Za-z_][A-Za-z0-9_]{3,63}/g) ?? []).filter(
          (term) => !stop.has(term.toLowerCase()),
        ),
      ),
    ].slice(0, 16);
  }

  observeRead(callId: string, path: string, content: string): void {
    if (!this.eligible) return;
    const source = sourceFromRead(callId, path, content);
    if (!source) return;
    const old = this.sources.findIndex((entry) => entry.path === source.path);
    if (old >= 0) this.sources.splice(old, 1);
    this.sources.push(source);
    if (this.sources.length > MAX_SOURCES) this.sources.shift();
  }

  /** Any non-source tool ends this turn's eligible read-only comparison. */
  disqualify(): void {
    this.eligible = false;
    this.sources.length = 0;
    this.selected = BASELINE_PROFILE;
    this.receipt.outcome = "ineligible";
    this.receipt.diagnosticCode = "HARNESS_NON_SOURCE_OPERATION";
  }

  fail(interrupted: boolean): void {
    if (this.receipt.outcome === "interrupted") return;
    const stopped = interrupted || this.binding.signal.aborted;
    this.receipt.outcome = stopped ? "interrupted" : "failed";
    this.receipt.diagnosticCode = stopped ? "HARNESS_CONSENT_OR_TURN_ENDED" : "HARNESS_TURN_FAILED";
  }

  forMode(mode: string): HarnessEvidenceAdaptation | undefined {
    if (mode !== "plan") this.disqualify();
    return this.eligible ? this : undefined;
  }

  observeTool(
    call: { id: string; name: string },
    text: string,
    outcome: {
      denied?: boolean;
      error?: string;
      result?: { isError?: boolean };
      detail: { type: string; filePath?: string };
    },
  ): void {
    if (!["read_file", "list_files", "grep"].includes(call.name)) {
      this.disqualify();
      return;
    }
    if (
      call.name === "read_file" &&
      !outcome.denied &&
      !outcome.error &&
      !outcome.result?.isError &&
      outcome.detail.type === "read" &&
      outcome.detail.filePath
    ) {
      this.observeRead(call.id, outcome.detail.filePath, text);
    }
  }

  async assertCurrent(): Promise<void> {
    if (this.turnSignal.aborted || this.binding.signal.aborted) this.stopped();
    try {
      await this.binding.assertCurrent();
    } catch {
      this.stopped();
    }
    if (this.turnSignal.aborted || this.binding.signal.aborted) this.stopped();
  }

  private stopped(): never {
    this.receipt.outcome = "interrupted";
    this.receipt.diagnosticCode = "HARNESS_CONSENT_OR_TURN_ENDED";
    throw new DOMException(
      "HARNESS_CONSENT_OR_TURN_ENDED: Adaptive workflows stopped. Continue the task with the baseline after turning it off.",
      "AbortError",
    );
  }

  async prepare(propose: Propose): Promise<string | null> {
    if (!this.eligible) return null;
    await this.assertCurrent();
    const baseline = assembleEvidence(this.sources, BASELINE_PROFILE, this.terms);
    const possibleTerms = this.terms.filter((term) =>
      this.sources.some((source) => source.content.includes(term)),
    ).length;
    if (
      !this.attempted &&
      this.sources.length >= 3 &&
      (baseline.coverage < this.sources.length || baseline.termCoverage < possibleTerms)
    ) {
      this.attempted = true;
      this.receipt.baselineCoverage = baseline.coverage;
      this.receipt.baselineTermCoverage = baseline.termCoverage;
      this.receipt.outcome = "baseline";
      this.receipt.diagnosticCode = "HARNESS_BASELINE_RETAINED";
      await this.select(propose, baseline);
    }
    await this.assertCurrent();
    const current = assembleEvidence(this.sources, this.selected, this.terms);
    if (this.attempted && this.selected !== BASELINE_PROFILE && !improves(current, baseline)) {
      this.selected = BASELINE_PROFILE;
      this.receipt.outcome = "baseline";
      this.receipt.diagnosticCode = "HARNESS_BASELINE_RETAINED";
    }
    // A layout is selected only for this snapshot; canonical messages stay intact.
    return this.attempted ? assembleEvidence(this.sources, this.selected, this.terms).text : null;
  }

  private async select(propose: Propose, baseline: EvidencePacket): Promise<void> {
    if (this.binding.harness === "harness2") {
      const profile = await selectHarness2Profile({
        sources: this.sources,
        terms: this.terms,
        propose: (prompt) => this.requestProposal(propose, prompt),
        record: (round) => this.receipt.rounds.push(round),
      });
      await this.assertCurrent();
      if (profile) {
        this.selected = profile;
        this.receipt.outcome = "selected";
        this.receipt.diagnosticCode = "HARNESS_SOURCE_LAYOUT_SELECTED";
      }
      return;
    }
    let feedback = "No candidate yet.";
    for (let round = 0; round < 2; round += 1) {
      const result = await this.requestProposal(propose, this.proposalPrompt(baseline, feedback));
      if (!result) break;
      const profile = result.toolCalls?.length ? null : parseProfile(result.text);
      const candidate = profile && assembleEvidence(this.sources, profile, this.terms);
      const improved = candidate && improves(candidate, baseline);
      let verdict: HarnessRuntimeReport["rounds"][number]["result"] = "invalid";
      if (profile) verdict = improved ? "selected" : "no-improvement";
      this.receipt.rounds.push({
        candidate: round + 1,
        parent: round === 0 ? null : round,
        result: verdict,
        coverage: candidate ? candidate.coverage : null,
        termCoverage: candidate ? candidate.termCoverage : null,
      });
      if (improved && profile) {
        this.selected = profile;
        this.receipt.outcome = "selected";
        this.receipt.diagnosticCode = "HARNESS_SOURCE_LAYOUT_SELECTED";
        break;
      }
      feedback = !profile
        ? "Rejected: invalid profile. Only the exact schema is accepted."
        : `Rejected: coverage ${candidate?.coverage}, task-term coverage ${candidate?.termCoverage}; ` +
          `must improve ${baseline.coverage}/${baseline.termCoverage} without reducing either.`;
    }
  }

  private proposalPrompt(baseline: EvidencePacket, feedback: string): string {
    return (
      "Select an observed-source presentation profile. Return exactly JSON matching " +
      '{"version":1,"bytesPerSource":1024|2048|4096,"excerpt":"head"|"head-tail"}, no other fields. ' +
      "These reviewed profiles only allocate an 8192-byte original-excerpt index. " +
      "Improve distinct source or exact task-term coverage without reducing the other. " +
      "This does not grade task correctness. " +
      JSON.stringify({
        sourceSignals: this.sources.map((entry) => ({
          bytes: Buffer.byteLength(entry.content),
          headTerms: this.terms.filter((term) => entry.content.slice(0, 512).includes(term)).length,
          tailTerms: this.terms.filter((term) => entry.content.slice(-512).includes(term)).length,
        })),
        baselineCoverage: baseline.coverage,
        baselineTermCoverage: baseline.termCoverage,
        feedback,
      })
    );
  }

  private async requestProposal(propose: Propose, prompt: string): Promise<ProposalResult | null> {
    await this.assertCurrent();
    this.receipt.extraCalls += 1;
    let result: ProposalResult;
    try {
      result = await propose(prompt, AbortSignal.any([this.turnSignal, this.binding.signal]));
    } catch {
      this.receipt.inputTokens = null;
      this.receipt.outputTokens = null;
      this.receipt.costUsd = null;
      await this.assertCurrent();
      this.receipt.outcome = "failed";
      this.receipt.diagnosticCode = "HARNESS_PROPOSER_FAILED";
      return null;
    }
    this.measure(result);
    await this.assertCurrent();
    return result;
  }
  private measure(result: ProposalResult): void {
    for (const key of ["inputTokens", "outputTokens", "costUsd"] as const) {
      const value = key === "costUsd" ? result.costUsd : result.usage?.[key];
      const valid =
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0 &&
        (key === "costUsd" || Number.isSafeInteger(value));
      const current = this.receipt[key];
      const total = current === null || !valid ? null : current + value;
      this.receipt[key] =
        total !== null &&
        Number.isFinite(total) &&
        (key === "costUsd" || Number.isSafeInteger(total))
          ? total
          : null;
    }
  }

  async finish(): Promise<void> {
    const selected = assembleEvidence(this.sources, this.selected, this.terms);
    this.receipt.sourceCount = this.sources.length;
    this.receipt.sourceBytes = this.sources.reduce(
      (sum, entry) => sum + Buffer.byteLength(entry.content),
      0,
    );
    this.receipt.selectedCoverage = selected.coverage;
    this.receipt.selectedTermCoverage = selected.termCoverage;
    const baseline = assembleEvidence(this.sources, BASELINE_PROFILE, this.terms);
    this.receipt.baselineCoverage = baseline.coverage;
    this.receipt.baselineTermCoverage = baseline.termCoverage;
    this.receipt.inputRevision = this.sources.length
      ? createHash("sha256")
          .update(JSON.stringify(this.sources.map((source) => [source.path, source.revision])))
          .digest("hex")
      : null;
    this.receipt.selectedProfile = this.selected;
    this.receipt.elapsedMs = Math.min(3_600_000, Math.max(0, Date.now() - this.startedAt));
    // A report failure must never mask the task result or replay a task.
    try {
      await this.binding.report(this.snapshot());
    } catch {
      // A denied report is not permission to deliver after revocation.
    } finally {
      await Promise.resolve()
        .then(() => this.binding.finalize?.())
        .catch(() => undefined);
    }
  }

  /** Metadata-only diagnostic for the runtime owner; never contains source text. */
  snapshot(): HarnessRuntimeReport {
    return structuredClone(this.receipt);
  }
}
