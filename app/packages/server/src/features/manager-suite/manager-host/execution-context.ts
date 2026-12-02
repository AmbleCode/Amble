import type { ManagerTask } from "@getpaseo/protocol/manager";
import {
  ManagerError,
  managerDigest,
  type ManagerAuthority,
  type ManagerDelegatedPorts,
  type ManagerExecutionObservationCapture,
} from "../manager/index.js";
import { createManagerPeerExecutionReviewContext } from "../manager-peer-execution/index.js";
import type { ManagerReviewExecutionContext } from "../manager-review/index.js";
import type { createManagerHostRuntime } from "./runtime.js";

/** Review context comes from actual native terminal journals, never model-authored status. */
export function createManagerExecutionContext(ports: {
  runtime(): ReturnType<typeof createManagerHostRuntime>;
  delegated?: ManagerDelegatedPorts;
}) {
  const captures = new Map<
    string,
    { context: ManagerReviewExecutionContext; assertCurrent(): void }
  >();
  // The original task and actor objects identify this trusted reader operation.
  // Equivalent wire values cannot borrow its previous native capture.
  const nativeCaptures = new WeakMap<
    ManagerTask,
    WeakMap<ManagerAuthority, ManagerExecutionObservationCapture>
  >();
  const key = (task: ManagerTask) =>
    managerDigest([
      task.id,
      task.proposal.digest,
      task.resultRevision,
      task.executionGeneration ?? 0,
    ]);
  const local = (task: ManagerTask, authority: ManagerAuthority) => {
    const current = ports.runtime().service.getEffectiveExecution(task.id, authority);
    const terminals = (current.plan?.steps ?? current.approvedEnvelope.steps).map((step) =>
      ports.runtime().service.getProducerTerminal(task.id, step.id, authority),
    );
    if (terminals.some((terminal) => !terminal)) throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return createManagerPeerExecutionReviewContext(
      {
        proposal: current.approvedEnvelope,
        generation: current.execution.generation,
        plan: current.plan,
      },
      terminals.flatMap((terminal) => (terminal ? [terminal] : [])),
    );
  };
  return {
    async read(
      task: ManagerTask,
      authority: ManagerAuthority,
    ): Promise<ManagerReviewExecutionContext> {
      const current = ports.runtime().service.getEffectiveExecution(task.id, authority);
      const stored = ports.runtime().store.getTask(task.id, authority.principalKey);
      if (stored?.delegation) {
        const record = ports
          .runtime()
          .store.execution.list(task.id)
          .find(
            (entry) =>
              entry.role === "reviewer" &&
              entry.executionReviewDispatch &&
              entry.resultRevision === task.resultRevision &&
              managerDigest(entry.execution) === managerDigest(current.execution),
          );
        const packet = record?.executionReviewDispatch;
        if (!packet || !ports.delegated?.validateExecutionReview)
          throw new ManagerError("MANAGER_REVIEW_REQUIRED");
        const native = await ports.delegated.validateExecutionReview(
          stored.delegation,
          packet,
          authority,
        );
        current.assertCurrent();
        native.assertCurrent();
        const context = createManagerPeerExecutionReviewContext(
          {
            proposal: packet.sourceTask.proposal,
            generation: packet.execution.generation,
            plan: packet.plan,
          },
          packet.producerTerminals,
        );
        const assertCurrent = () => {
          authority.assertCurrent();
          native.assertCurrent();
          const latest = ports.runtime().store.execution.get(record.id);
          const effective = ports.runtime().service.getEffectiveExecution(task.id, authority);
          if (
            managerDigest(latest?.executionReviewDispatch) !== managerDigest(packet) ||
            managerDigest(effective.execution) !== managerDigest(packet.execution)
          )
            throw new ManagerError("MANAGER_RESULT_STALE");
        };
        assertCurrent();
        captures.set(key(task), { context, assertCurrent });
        return context;
      }
      authority.assertCurrent();
      const service = ports.runtime().service;
      if (typeof service.readExecutionObservations !== "function")
        throw new ManagerError("MANAGER_UNAVAILABLE");
      const previous = nativeCaptures.get(task)?.get(authority);
      const native = await service.readExecutionObservations(task, authority, previous);
      authority.assertCurrent();
      current.assertCurrent();
      native.assertCurrent();
      const context = createManagerPeerExecutionReviewContext(
        {
          proposal: native.approvedEnvelope,
          generation: native.execution.generation,
          plan: native.plan,
        },
        [...native.producerTerminals],
      );
      const assertCurrent = () => {
        authority.assertCurrent();
        native.assertCurrent();
        if (managerDigest(local(task, authority)) !== managerDigest(context))
          throw new ManagerError("MANAGER_RESULT_STALE");
      };
      assertCurrent();
      let actors = nativeCaptures.get(task);
      if (!actors) {
        actors = new WeakMap();
        nativeCaptures.set(task, actors);
      }
      actors.set(authority, native);
      captures.set(key(task), { context, assertCurrent });
      return context;
    },
    assertCurrent(
      task: ManagerTask,
      context: ManagerReviewExecutionContext,
      authority: ManagerAuthority,
    ) {
      authority.assertCurrent();
      const current = captures.get(key(task));
      if (!current || managerDigest(current.context) !== managerDigest(context))
        throw new ManagerError("MANAGER_REVIEW_REQUIRED");
      current.assertCurrent();
    },
  };
}
