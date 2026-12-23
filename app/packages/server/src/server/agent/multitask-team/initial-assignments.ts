import type { TaskQueueService } from "./task-queue-service.js";

/** The journal's saved worker identities bridge creation to the existing durable queue. */
export async function queueInitialAssignments(input: {
  service: TaskQueueService | undefined;
  parentId: string;
  teamId: string;
  workers: Array<{ index: number; agentId: string }>;
  assignments: Array<{ initialPrompt: string; subscribe?: boolean; detached?: boolean }>;
  assertActive(): void;
}): Promise<string> {
  if (!input.service)
    throw new Error(
      "AGENT_MULTITASK_DISPATCH_INVALID: The initial assignment queue is unavailable.",
    );
  const requestId = `initial:${input.teamId}`;
  await input.service.enqueue({
    parentId: input.parentId,
    requestId,
    assertCanEnqueue: input.assertActive,
    tasks: input.workers.map((worker) => ({
      id: String(worker.index),
      agentId: worker.agentId,
      objective: input.assignments[worker.index].initialPrompt,
      // The same default as create_agent: an attached worker reports to its parent.
      notifyOnFinish:
        input.assignments[worker.index].subscribe ?? !input.assignments[worker.index].detached,
      expectedOutputs: [],
      completionCriteria: [],
      dependsOn: [],
      onDependencyFailure: "block",
    })),
  });
  return requestId;
}
