import {
  ManagerReviewSchema,
  ManagerTaskSchema,
  type ManagerReview,
} from "@getpaseo/protocol/manager";
import {
  ManagerReviewError,
  type ManagerCanonicalReviewEvidence,
  type ManagerReviewInput,
  type ManagerReviewPorts,
  type ManagerReviewAuthority,
  type ManagerExecutionReviewInput,
} from "./contracts.js";
import { inspectManagerReviewAgents, sameManagerReviewAgent } from "./identity.js";
import { isAbortError } from "../abort-error.js";
import { checkManagerReviewOutputs, checkManagerReviewSources } from "./outputs.js";
import {
  managerReviewCurrent,
  prepareManagerReview,
  type ManagerReviewPreparationGate,
} from "./prepare.js";
import { ManagerReviewInspectionReceiptSchema } from "./inspection.js";
import type { ManagerTask } from "@getpaseo/protocol/manager";
import {
  createManagerReviewRequest,
  createManagerReviewPrompt,
  createManagerExecutionReviewRequest,
  createManagerExecutionReviewPrompt,
  managerReviewDigest,
  ManagerReviewVerdictSchema,
  sameManagerReviewRequest,
} from "./request.js";
import {
  requireManagerReviewExecutionContext,
  managerReviewExecutionContextDigest,
  type ManagerReviewExecutionContext,
} from "./execution-context.js";

type BoundReviewInput = ManagerReviewInput & { executionContext?: ManagerReviewExecutionContext };
function expectedRequest(input: BoundReviewInput) {
  return input.executionContext
    ? createManagerExecutionReviewRequest(
        input.task,
        input.queueTask.id,
        input.inspectionReceipt!,
        input.executionContext,
      )
    : createManagerReviewRequest(input.task, input.queueTask.id, input.inspectionReceipt!);
}
function expectedObjective(input: BoundReviewInput) {
  return input.executionContext
    ? createManagerExecutionReviewPrompt(
        input.task,
        input.queueTask.id,
        input.inspectionReceipt!,
        input.executionContext,
      )
    : createManagerReviewPrompt(input.task, input.queueTask.id, input.inspectionReceipt!);
}

function dispatchMatches(
  input: BoundReviewInput,
  evidence: ManagerCanonicalReviewEvidence,
): boolean {
  const request = expectedRequest(input);
  const objective = expectedObjective(input);
  return (
    evidence.dispatch.messageId === input.queueTask.messageId &&
    evidence.dispatch.turnId === evidence.turnId &&
    evidence.dispatch.agentId === input.reviewer.placement.agentId &&
    evidence.dispatch.hostId === input.reviewer.placement.hostId &&
    evidence.dispatch.requestDigest === request.requestDigest &&
    evidence.dispatch.epoch === evidence.epoch &&
    input.queueTask.objective === objective &&
    evidence.dispatch.objectiveDigest === managerReviewDigest(objective) &&
    /^[a-f0-9]{64}$/.test(evidence.dispatch.textDigest) &&
    !!evidence.dispatch.itemId &&
    Number.isSafeInteger(evidence.dispatch.sequence) &&
    evidence.dispatch.sequence >= 0 &&
    evidence.dispatch.sequence < evidence.sequence
  );
}

function evidenceMatches(
  input: BoundReviewInput,
  evidence: ManagerCanonicalReviewEvidence,
): boolean {
  const expected = expectedRequest(input);
  return (
    sameManagerReviewRequest(evidence.request, expected) &&
    evidence.messageId === input.queueTask.messageId &&
    sameManagerReviewAgent(evidence.reviewer, input.reviewer) &&
    !!evidence.turnId &&
    !!evidence.itemId &&
    !!evidence.epoch &&
    Number.isSafeInteger(evidence.sequence) &&
    evidence.sequence >= 0 &&
    evidence.terminal.status === "completed" &&
    evidence.terminal.turnId === evidence.turnId &&
    dispatchMatches(input, evidence) &&
    evidence.text.length <= 16_000 &&
    Number.isFinite(Date.parse(evidence.completedAt))
  );
}

function parseVerdict(input: BoundReviewInput, evidence: ManagerCanonicalReviewEvidence) {
  try {
    const verdict = ManagerReviewVerdictSchema.parse(JSON.parse(evidence.text));
    const { verdict: _verdict, summary: _summary, ...request } = verdict;
    if (!sameManagerReviewRequest(request, expectedRequest(input))) return undefined;
    return verdict;
  } catch {
    return undefined;
  }
}

function evidenceKey(evidence: ManagerCanonicalReviewEvidence): string {
  return managerReviewDigest(JSON.stringify(evidence));
}

function canQualifyReview(input: ManagerReviewInput, ports: ManagerReviewPorts): boolean {
  return (
    typeof ports.assertEvidenceCurrent === "function" &&
    typeof ports.assertInspectionCurrent === "function" &&
    !!input.inspectionReceipt &&
    ["in_review", "ready", "complete"].includes(input.task.state) &&
    !!input.task.approved &&
    input.queueTask.phase === "completed" &&
    !!input.queueTask.messageId
  );
}

function reviewSummary(input: ManagerReviewInput, summary: string): string {
  const receipt = input.inspectionReceipt!;
  return receipt.sourceLimited || receipt.outputs.some((output) => output.limited)
    ? `${summary.slice(0, 1700)} Review covers bounded stored content; omitted content remains unverified.`
    : summary;
}

/** The last fence before a verdict is returned. */
async function finalEvidenceFence(
  ports: ManagerReviewPorts,
  input: BoundReviewInput,
  evidence: ManagerCanonicalReviewEvidence,
): Promise<void> {
  await ports.assertEvidenceCurrent(input, evidence);
  // The review can be cancelled or revoked while the evidence fence is awaited.
  if (input.signal?.aborted || input.authority.signal?.aborted) throw new ManagerReviewError();
  input.authority.assertCurrent();
}

/** Independent review qualification only. It never completes, dispatches or rewrites a task. */
export class ManagerReviewService {
  private readonly active = new Set<AbortController>();
  private readonly pending = new Set<Promise<unknown>>();
  private readonly nativeActors = new WeakMap<ManagerReviewAuthority, ManagerReviewAuthority>();
  private readonly executionGates = new WeakMap<
    ManagerReviewAuthority,
    ManagerReviewPreparationGate
  >();
  private closed = false;
  constructor(private readonly ports: ManagerReviewPorts) {}

  close(): void {
    this.closed = true;
    for (const controller of this.active) controller.abort();
  }

  async settled(): Promise<void> {
    await Promise.allSettled(this.pending);
  }

  private async operation<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.closed) throw new ManagerReviewError();
    const controller = new AbortController();
    this.active.add(controller);
    const operation = run(controller.signal);
    this.pending.add(operation);
    try {
      return await operation;
    } catch (error) {
      // A superseded or canceled preparation is not a review verdict. Keep the
      // cancellation intact so the caller can retry it, and keep every other cause on
      // the refusal instead of collapsing it into an anonymous MANAGER_REVIEW_REQUIRED.
      if (isAbortError(error)) throw error;
      throw new ManagerReviewError(error);
    } finally {
      this.active.delete(controller);
      this.pending.delete(operation);
    }
  }

  async prepareReview(task: ManagerTask, attemptId: string, authority: ManagerReviewAuthority) {
    return this.operation((signal) =>
      prepareManagerReview(this.ports, task, attemptId, authority, signal),
    );
  }

  private async nativeCall<T>(
    authority: ManagerReviewAuthority,
    run: (native: ManagerReviewAuthority) => Promise<T>,
  ): Promise<T> {
    const native = this.nativeActors.get(authority);
    if (!native) return run(authority);
    const gate = this.executionGates.get(authority)!;
    await gate.current();
    authority.assertCurrent();
    const result = await run(native);
    gate.assertActorCurrent();
    await gate.current();
    authority.assertCurrent();
    return result;
  }

  private nativeFence(
    authority: ManagerReviewAuthority,
    run: (native: ManagerReviewAuthority) => void,
  ): void {
    const native = this.nativeActors.get(authority);
    if (!native) return run(authority);
    authority.assertCurrent();
    run(native);
    authority.assertCurrent();
  }

  private async nativeAwaitedFence(
    authority: ManagerReviewAuthority,
    run: (native: ManagerReviewAuthority) => Promise<void>,
  ): Promise<void> {
    const native = this.nativeActors.get(authority);
    if (!native) return run(authority);
    authority.assertCurrent();
    await run(native);
    authority.assertCurrent();
  }

  /** Original actor identity stays private to this class; wire/model values cannot register a facade. */
  private readPorts(): ManagerReviewPorts {
    const ports = { ...this.ports };
    if (typeof this.ports.readDeliverable === "function")
      ports.readDeliverable = (output, options) =>
        this.nativeCall(options.authority, (native) =>
          this.ports.readDeliverable(
            output,
            native === options.authority ? options : { ...options, authority: native },
          ),
        );
    if (typeof this.ports.inspectAgent === "function")
      ports.inspectAgent = (placement, authority) =>
        this.nativeCall(authority, (native) => this.ports.inspectAgent(placement, native));
    if (typeof this.ports.revalidateSources === "function")
      ports.revalidateSources = (task, authority) =>
        this.nativeCall(authority, (native) => this.ports.revalidateSources(task, native));
    if (typeof this.ports.readReviewEvidence === "function")
      ports.readReviewEvidence = (input) =>
        this.nativeCall(input.authority, (native) =>
          this.ports.readReviewEvidence(
            native === input.authority ? input : { ...input, authority: native },
          ),
        );
    if (typeof this.ports.assertInspectionCurrent === "function")
      ports.assertInspectionCurrent = (task, receipt, authority) =>
        this.nativeFence(authority, (native) =>
          this.ports.assertInspectionCurrent(task, receipt, native),
        );
    if (typeof this.ports.assertEvidenceCurrent === "function")
      ports.assertEvidenceCurrent = (input, evidence) =>
        this.nativeAwaitedFence(input.authority, (native) =>
          this.ports.assertEvidenceCurrent(
            native === input.authority ? input : { ...input, authority: native },
            evidence,
          ),
        );
    return ports;
  }

  private async executionAuthority(
    task: ManagerTask,
    value: ManagerReviewExecutionContext,
    base: ManagerReviewAuthority,
    signal: AbortSignal,
  ) {
    const assertActorCurrent = () => {
      if (signal.aborted || base.signal?.aborted) throw new ManagerReviewError();
      base.assertCurrent();
      if (signal.aborted || base.signal?.aborted) throw new ManagerReviewError();
    };
    assertActorCurrent();
    // Reuse this exact parsed task/context for every native read and fence in the operation.
    task = ManagerTaskSchema.parse(task);
    const context = requireManagerReviewExecutionContext(task, value);
    const expectedDigest = managerReviewExecutionContextDigest(context);
    const read = this.ports.readExecutionContext;
    const fence = this.ports.assertExecutionContextCurrent;
    if (!read || !fence) throw new ManagerReviewError();
    const matches = (actual: ManagerReviewExecutionContext | undefined) => {
      if (!actual || managerReviewExecutionContextDigest(actual) !== expectedDigest)
        throw new ManagerReviewError();
    };
    const assertCurrent = () => {
      assertActorCurrent();
      fence(task, context, base);
      assertActorCurrent();
    };
    const current = async () => {
      assertActorCurrent();
      await base.recheck();
      assertActorCurrent();
      const actual = await read(task, base);
      assertActorCurrent();
      matches(actual);
      assertCurrent();
    };
    await current();
    const facade: ManagerReviewAuthority = {
      ...base,
      signal: base.signal,
      assertCurrent,
      recheck: current,
    };
    this.nativeActors.set(facade, base);
    this.executionGates.set(facade, { assertActorCurrent, current });
    return { task, context, authority: facade };
  }

  async prepareExecutionReview(
    task: ManagerTask,
    attemptId: string,
    authority: ManagerReviewAuthority,
    context: ManagerReviewExecutionContext,
  ) {
    return this.operation(async (signal) => {
      const fixed = await this.executionAuthority(task, context, authority, signal);
      return prepareManagerReview(
        this.readPorts(),
        fixed.task,
        attemptId,
        fixed.authority,
        signal,
        fixed.context,
        this.executionGates.get(fixed.authority),
      );
    });
  }

  async qualifyExecutionReview(input: ManagerExecutionReviewInput): Promise<ManagerReview> {
    return this.operation(async (operationSignal) => {
      const signal = input.signal
        ? AbortSignal.any([input.signal, operationSignal])
        : operationSignal;
      const fixed = await this.executionAuthority(
        input.task,
        input.executionContext,
        input.authority,
        signal,
      );
      return this.qualifyBoundReview({
        ...input,
        task: fixed.task,
        executionContext: fixed.context,
        authority: fixed.authority,
        signal,
      });
    });
  }

  async qualifyReview(input: ManagerReviewInput): Promise<ManagerReview> {
    return this.operation((signal) =>
      this.qualifyBoundReview({
        ...input,
        executionContext: undefined,
        signal: input.signal ? AbortSignal.any([input.signal, signal]) : signal,
      }),
    );
  }

  private preparationGate(authority: ManagerReviewAuthority) {
    const gate = this.executionGates.get(authority);
    if (gate) gate.assertActorCurrent();
    else authority.assertCurrent();
    return gate;
  }

  private async qualifyBoundReview(input: BoundReviewInput): Promise<ManagerReview> {
    const ports = this.readPorts();
    const gate = this.preparationGate(input.authority);
    const task = ManagerTaskSchema.parse(input.task);
    const fixed: BoundReviewInput = {
      ...input,
      task,
      reviewer: structuredClone(input.reviewer),
      producers: structuredClone(input.producers),
      queueTask: { ...input.queueTask },
      inspectionReceipt:
        input.inspectionReceipt &&
        ManagerReviewInspectionReceiptSchema.parse(input.inspectionReceipt),
    };
    const current = gate?.current ?? managerReviewCurrent(fixed.authority, fixed.signal);
    await current();
    const base: ManagerReview = {
      attemptId: fixed.queueTask.id,
      resultRevision: task.resultRevision,
      status: "unavailable",
      outputDigests: task.deliverables.map((output) => output.digest),
      summary: "Review evidence is unavailable.",
    };
    if (!canQualifyReview(fixed, ports)) return base;
    if (!(await inspectManagerReviewAgents(ports, fixed, current))) return base;
    if (
      !(await checkManagerReviewOutputs(ports, fixed, current)) ||
      !(await checkManagerReviewSources(ports, fixed, current))
    )
      return {
        ...base,
        status: "stale",
        summary: "The output or selected source evidence changed.",
      };
    const prepared = await prepareManagerReview(
      ports,
      task,
      fixed.queueTask.id,
      fixed.authority,
      fixed.signal,
      fixed.executionContext,
      gate,
    );
    await current();
    if (prepared.inspectionReceipt.inspectionDigest !== fixed.inspectionReceipt!.inspectionDigest)
      return {
        ...base,
        status: "stale",
        summary: "The inspected output or source context changed.",
      };
    const evidence = await ports.readReviewEvidence(fixed);
    await current();
    if (!evidence || !evidenceMatches(fixed, evidence)) return base;
    const verdict = parseVerdict(fixed, evidence);
    if (!verdict) return base;
    if (
      verdict.verdict === "passed" &&
      fixed.inspectionReceipt!.outputs.some((output) => !output.passages.length)
    )
      return { ...base, summary: "An output has no inspectable stored content." };
    // Final reads are actual bytes/source snapshots and exact canonical evidence, not provider claims.
    if (
      !(await checkManagerReviewOutputs(ports, fixed, current)) ||
      !(await checkManagerReviewSources(ports, fixed, current))
    )
      return {
        ...base,
        status: "stale",
        summary: "The output or selected source evidence changed.",
      };
    const fresh = await ports.readReviewEvidence(fixed);
    await current();
    if (!fresh || !evidenceMatches(fixed, fresh) || evidenceKey(fresh) !== evidenceKey(evidence))
      return { ...base, status: "stale", summary: "The reviewer evidence changed." };
    if (!(await inspectManagerReviewAgents(ports, fixed, current))) return base;
    await current();
    await finalEvidenceFence(ports, fixed, fresh);
    return ManagerReviewSchema.parse({
      ...base,
      status: verdict.verdict,
      summary: reviewSummary(fixed, verdict.summary),
      reviewer: fixed.reviewer.placement,
      turnId: fresh.turnId,
      itemId: fresh.itemId,
      evidenceDigest: managerReviewDigest(fresh.text),
      completedAt: fresh.completedAt,
    });
  }
}

export function createManagerReviewService(ports: ManagerReviewPorts): ManagerReviewService {
  return new ManagerReviewService(ports);
}
