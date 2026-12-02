import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { ResponsibilityScope, RepairProposal } from "../event-responsibilities/index.js";

export interface ReviewedWorkflow {
  conversationId: string;
  prompt: string;
  runningSeconds: number;
  reportedCostUsd: number | null;
  configHash: string;
  reviewHash: string;
  provider: string;
  model: string;
  mode: string | null;
}
export interface WorkflowResult {
  proposalId: string;
  agentId: string;
  requestIdentity: string;
  state: "claimed" | "admitted" | "started" | "unknown" | "blocked";
  phase?: "claim" | "create" | "limits" | "start" | "complete";
  diagnosticCode?: "event_workflow_unknown";
}
export interface WorkflowState {
  version: 1;
  binding: string;
  enabled: boolean;
  reviewRequired: boolean;
  reviewed: ReviewedWorkflow | null;
  results: WorkflowResult[];
}
export interface WorkflowPorts {
  actorId: string;
  scope: ResponsibilityScope;
  assertCurrent(): Promise<void>;
  assertLive?(): void;
  /** Returns only host-validated metadata/hash, never credentials or source paths. */
  configuration(conversationId: string): Promise<{
    hash: string;
    provider: string;
    model: string;
    mode: string | null;
  }>;
  persistence: { load(): WorkflowState | null; save(state: WorkflowState): void };
  claim(proposalId: string): { prompt: string };
  /** Retained normal admission; create with stable ID and no first prompt. */
  create(
    reviewed: ReviewedWorkflow,
    result: WorkflowResult,
    assertCurrent: () => Promise<void>,
    assertLive: () => void,
  ): Promise<void>;
  find(result: WorkflowResult): Promise<"absent" | "admitted" | "started">;
  persistLimits(
    agentId: string,
    limits: {
      runningSeconds: number;
      reportedCostUsd: number | null;
    },
    assertCurrent: () => Promise<void>,
  ): Promise<void>;
  /** Retained normal first-turn path, with stable clientMessageId. */
  start(
    agentId: string,
    prompt: string,
    requestIdentity: string,
    assertCurrent: () => Promise<void>,
    assertLive: () => void,
  ): Promise<void>;
}
export class WorkflowError extends Error {
  constructor(
    readonly code: "denied" | "review_required" | "storage_failed" | "unknown" | "unavailable",
  ) {
    super(`event_workflow_${code}`);
  }
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

/** Bounded composition of existing capture, admission and budget owners. No execution engine. */
export class EventWorkflowService {
  private state: WorkflowState;
  private disposed = false;
  private failed = false;
  private lane: Promise<void> = Promise.resolve();
  constructor(private readonly ports: WorkflowPorts) {
    const binding = hash([ports.actorId, ports.scope]);
    const saved = ports.persistence.load();
    if (saved && (saved.version !== 1 || saved.binding !== binding || saved.results.length > 100))
      throw new WorkflowError("storage_failed");
    this.state = saved ?? {
      version: 1,
      binding,
      enabled: false,
      reviewRequired: false,
      reviewed: null,
      results: [],
    };
  }
  private async current(reviewed?: ReviewedWorkflow) {
    if (this.disposed) throw new WorkflowError("denied");
    if (this.failed) throw new WorkflowError("storage_failed");
    await this.ports.assertCurrent();
    if (this.disposed) throw new WorkflowError("denied");
    if (reviewed) {
      const config = await this.ports.configuration(reviewed.conversationId);
      await this.ports.assertCurrent();
      if (this.disposed) throw new WorkflowError("denied");
      if (config.hash !== reviewed.configHash) {
        if (!this.state.reviewRequired)
          this.commit({ ...this.state, enabled: false, reviewRequired: true });
        throw new WorkflowError("review_required");
      }
    }
  }
  private commit(next: WorkflowState) {
    try {
      const saved = this.ports.persistence.load();
      if (saved && !isDeepStrictEqual(saved, this.state)) throw new Error();
      this.ports.persistence.save(structuredClone(next));
      this.state = next;
    } catch {
      this.failed = true;
      throw new WorkflowError("storage_failed");
    }
  }
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.lane.then(operation);
    this.lane = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  async snapshot() {
    await this.current();
    if (this.state.reviewed && !this.state.reviewRequired) {
      try {
        await this.current(this.state.reviewed);
      } catch (error) {
        if (!(error instanceof WorkflowError)) throw error;
        if (error.code === "unavailable")
          this.commit({ ...this.state, enabled: false, reviewRequired: true });
        else if (error.code !== "review_required") throw error;
      }
    }
    return structuredClone({
      enabled: this.state.enabled,
      reviewRequired: this.state.reviewRequired,
      reviewed: this.state.reviewed,
      results: this.state.results,
    });
  }
  review(input: {
    conversationId: string;
    prompt: string;
    runningSeconds: number;
    reportedCostUsd: number | null;
  }) {
    return this.serialize(async () => {
      await this.current();
      if (
        !input.prompt.trim() ||
        input.prompt.length > 4096 ||
        !Number.isInteger(input.runningSeconds) ||
        input.runningSeconds < 1 ||
        input.runningSeconds > 86400 ||
        (input.reportedCostUsd !== null &&
          (!Number.isFinite(input.reportedCostUsd) ||
            input.reportedCostUsd <= 0 ||
            input.reportedCostUsd > 100000))
      )
        throw new WorkflowError("unavailable");
      const config = await this.ports.configuration(input.conversationId);
      await this.current();
      if (!config.model || input.reportedCostUsd !== null) throw new WorkflowError("unavailable");
      const reviewed = {
        ...input,
        prompt: input.prompt.trim(),
        configHash: config.hash,
        provider: config.provider,
        model: config.model,
        mode: config.mode,
        reviewHash: hash([this.state.binding, input, config]),
      };
      this.commit({ ...this.state, reviewed, enabled: false, reviewRequired: false });
      await this.current(reviewed);
      return this.snapshot();
    });
  }
  enable(enabled: boolean, reviewHash?: string) {
    return this.serialize(async () => {
      await this.current();
      const reviewed = this.state.reviewed;
      if (enabled && (this.state.reviewRequired || !reviewed || reviewed.reviewHash !== reviewHash))
        throw new WorkflowError("review_required");
      if (enabled && reviewed) await this.current(reviewed);
      this.commit({ ...this.state, enabled });
      await this.current(enabled && reviewed ? reviewed : undefined);
      return this.snapshot();
    });
  }
  observe(proposal: RepairProposal): Promise<void> {
    return this.serialize(async () => {
      await this.current();
      const reviewed = this.state.reviewed;
      if (
        !this.state.enabled ||
        this.state.reviewRequired ||
        !reviewed ||
        proposal.state !== "review" ||
        this.state.results.some((result) => result.proposalId === proposal.id) ||
        this.state.results.length >= 100
      )
        return;
      await this.current(reviewed);
      // Durable identity BEFORE capture handoff and any async creation. Unknown never recreates.
      const result: WorkflowResult = {
        proposalId: proposal.id,
        agentId: randomUUID(),
        requestIdentity: `event-workflow-${proposal.id}`,
        state: "claimed",
      };
      this.commit({ ...this.state, results: [...this.state.results, result] });
      let phase: WorkflowResult["phase"] = "claim";
      try {
        await this.current(reviewed);
        const claim = this.ports.claim(proposal.id);
        await this.current(reviewed);
        phase = "create";
        await this.ports.create(
          reviewed,
          result,
          () => this.current(reviewed),
          () => {
            if (this.disposed) throw new WorkflowError("denied");
            this.ports.assertLive?.();
          },
        );
        await this.current(reviewed);
        phase = "limits";
        this.update(result, "admitted", phase);
        await this.ports.persistLimits(
          result.agentId,
          {
            runningSeconds: reviewed.runningSeconds,
            reportedCostUsd: reviewed.reportedCostUsd,
          },
          () => this.current(reviewed),
        );
        await this.current(reviewed);
        // Persist uncertain start BEFORE calling the first-turn owner.
        phase = "start";
        this.update(result, "unknown", phase);
        await this.current(reviewed);
        await this.ports.start(
          result.agentId,
          `${reviewed.prompt}\n\n${claim.prompt}`,
          result.requestIdentity,
          () => this.current(reviewed),
          () => {
            if (this.disposed) throw new WorkflowError("denied");
            this.ports.assertLive?.();
          },
        );
        await this.current(reviewed);
        this.update(result, "started", "complete");
      } catch {
        // No second create/send. Reconciliation only reads the retained stable identity.
        if (!this.failed && !this.disposed) this.update(result, "unknown", phase);
      }
    });
  }
  reconcile(proposalId: string) {
    return this.serialize(async () => {
      await this.current();
      const result = this.state.results.find((entry) => entry.proposalId === proposalId);
      if (!result) throw new WorkflowError("unknown");
      const found = await this.ports.find(result);
      await this.current();
      if (found === "started" || (found === "admitted" && result.state !== "started"))
        this.update(result, found);
      return this.snapshot();
    });
  }
  private update(
    result: WorkflowResult,
    state: WorkflowResult["state"],
    phase?: WorkflowResult["phase"],
  ) {
    this.commit({
      ...this.state,
      results: this.state.results.map((entry) =>
        entry.proposalId === result.proposalId
          ? {
              ...entry,
              state,
              ...(phase ? { phase } : {}),
              ...(state === "unknown" ? { diagnosticCode: "event_workflow_unknown" as const } : {}),
            }
          : entry,
      ),
    });
  }
  dispose() {
    this.disposed = true;
  }
}
