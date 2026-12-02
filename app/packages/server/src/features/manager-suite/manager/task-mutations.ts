import { randomUUID } from "node:crypto";
import {
  ManagerTaskSchema,
  type ManagerInput,
  type ManagerProposal,
  type ManagerTask,
} from "@getpaseo/protocol/manager";
import type { ManagerAuthority } from "./service.js";
import type { ManagerStore, StoredManagerTask } from "./store.js";
import { ManagerError } from "./errors.js";

export function requireTask(
  store: ManagerStore,
  taskId: string,
  principalKey: string,
): StoredManagerTask {
  const record = store.getTask(taskId, principalKey);
  if (!record) throw new ManagerError("MANAGER_INVALID_REQUEST");
  store.requireManager(record.task.managerId, principalKey);
  return record;
}

function mutation(managerId: string, authority: ManagerAuthority) {
  return {
    managerId,
    principalKey: authority.principalKey,
    requestId: authority.requestId,
    assertCurrent: () => authority.assertCurrent(),
  };
}

function revision(record: StoredManagerTask, expected: number): void {
  if (record.task.revision !== expected) throw new ManagerError("MANAGER_REVISION_CONFLICT");
}

export function proposeTask(
  store: ManagerStore,
  input: Extract<ManagerInput, { action: "propose" }>,
  proposal: ManagerProposal,
  authority: ManagerAuthority,
  projectReservationId?: string,
): ManagerTask {
  return store.mutateTask(mutation(input.managerId, authority), input, () => {
    const now = new Date().toISOString();
    return {
      version: 1,
      principalKey: authority.principalKey,
      projectReservationId,
      task: ManagerTaskSchema.parse({
        id: randomUUID(),
        managerId: input.managerId,
        revision: 0,
        request: input.request,
        outcome: proposal.outcome,
        state: "awaiting_approval",
        proposal,
        resultRevision: 0,
        deliverables: [],
        createdAt: now,
        updatedAt: now,
      }),
    };
  });
}

export function updateTaskProposal(
  store: ManagerStore,
  input: Extract<ManagerInput, { action: "updateProposal" }>,
  proposal: ManagerProposal,
  authority: ManagerAuthority,
  projectReservationId?: string,
): ManagerTask {
  const { task } = requireTask(store, input.taskId, authority.principalKey);
  return store.mutateTask(mutation(task.managerId, authority), input, () => {
    const previous = requireTask(store, input.taskId, authority.principalKey);
    if (previous.delegation) throw new ManagerError("MANAGER_ACCESS_DENIED");
    revision(previous, input.expectedRevision);
    if (
      ![
        "proposed",
        "awaiting_approval",
        "needs_input",
        "ready",
        "complete",
        "cancelled",
        "failed",
      ].includes(previous.task.state)
    )
      throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
    return {
      version: 1,
      principalKey: authority.principalKey,
      projectReservationId,
      task: ManagerTaskSchema.parse({
        ...previous.task,
        revision: previous.task.revision + 1,
        proposal,
        outcome: proposal.outcome,
        state: "awaiting_approval",
        approved: undefined,
        executionGeneration: undefined,
        queue: undefined,
        review: undefined,
        failure: undefined,
        deliverables: [],
        resultRevision: previous.task.resultRevision + 1,
        updatedAt: new Date().toISOString(),
      }),
    };
  });
}

export function approveTask(
  store: ManagerStore,
  input: Extract<ManagerInput, { action: "approve" }>,
  authority: ManagerAuthority,
): ManagerTask {
  if (
    authority.origin !== "user" ||
    !authority.durablePrincipal ||
    authority.durablePrincipal.principalKey !== authority.principalKey
  )
    throw new ManagerError("MANAGER_ACCESS_DENIED");
  const { task } = requireTask(store, input.taskId, authority.principalKey);
  const principal = authority.durablePrincipal;
  return store.mutateTask(mutation(task.managerId, authority), input, () => {
    const previous = requireTask(store, input.taskId, authority.principalKey);
    if (previous.delegation) throw new ManagerError("MANAGER_ACCESS_DENIED");
    revision(previous, input.expectedRevision);
    if (
      previous.task.proposal.revision !== input.proposalRevision ||
      previous.task.proposal.digest !== input.proposalDigest
    )
      throw new ManagerError("MANAGER_REVISION_CONFLICT");
    if (
      !(["proposed", "awaiting_approval"] as string[]).includes(previous.task.state) ||
      previous.task.approved
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    const now = new Date().toISOString();
    return {
      ...previous,
      approvedEnvelope: previous.task.proposal,
      authorityKey: principal.authorityKey,
      durablePrincipal: principal,
      task: ManagerTaskSchema.parse({
        ...previous.task,
        revision: previous.task.revision + 1,
        state: "queued",
        updatedAt: now,
        approved: {
          proposalRevision: input.proposalRevision,
          proposalDigest: input.proposalDigest,
          approvedAt: now,
          requestId: authority.requestId,
        },
      }),
    };
  });
}

export function cancelTask(
  store: ManagerStore,
  input: Extract<ManagerInput, { action: "cancel" }>,
  authority: ManagerAuthority,
): ManagerTask {
  const { task } = requireTask(store, input.taskId, authority.principalKey);
  return store.mutateTask(mutation(task.managerId, authority), input, () => {
    const previous = requireTask(store, input.taskId, authority.principalKey);
    revision(previous, input.expectedRevision);
    if (previous.task.state === "complete") throw new ManagerError("MANAGER_INVALID_REQUEST");
    return {
      ...previous,
      task: ManagerTaskSchema.parse({
        ...previous.task,
        revision: previous.task.revision + 1,
        state: "cancelled",
        updatedAt: new Date().toISOString(),
      }),
    };
  });
}

/** Host progress CAS retains the immutable proposal, approval issuer and envelope. */
export function progressTask(
  store: ManagerStore,
  previous: StoredManagerTask,
  key: string,
  changes: Partial<ManagerTask>,
  assertCurrent?: () => void,
): ManagerTask {
  return store.mutateTask(
    {
      managerId: previous.task.managerId,
      principalKey: previous.principalKey,
      requestId: `manager:${key}`,
      assertCurrent,
    },
    { action: "progress", taskId: previous.task.id, revision: previous.task.revision, changes },
    () => {
      const current = requireTask(store, previous.task.id, previous.principalKey);
      revision(current, previous.task.revision);
      return {
        ...current,
        task: ManagerTaskSchema.parse({
          ...current.task,
          ...changes,
          proposal: current.task.proposal,
          approved: current.task.approved,
          revision: current.task.revision + 1,
          updatedAt: new Date().toISOString(),
        }),
      };
    },
  );
}
