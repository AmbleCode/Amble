import type {
  ManagerTask,
  ManagerIdentity,
  ManagerDeliverable,
  ManagerSourceEvidence,
} from "@getpaseo/protocol/manager";
import {
  managerDigest,
  assertManagerAdaptation,
  type ManagerAdaptationAdmission,
  type ManagerAuthority,
  type ManagerExecutionPlan,
} from "../manager/index.js";
import { ManagerPeerError } from "../manager-peer/index.js";
import type { createLocalManagerHost } from "../manager-host/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";

type Host = ReturnType<typeof createLocalManagerHost>;

/** Dispatch revalidation keeps the ordinary full Source proof for an already installed plan. */
export function captureManagerCurrentSourceExecution(
  host: Host,
  input: { task: ManagerTask; plan: ManagerExecutionPlan },
  authority: ManagerAuthority,
) {
  const task = structuredClone(input.task);
  const plan = structuredClone(input.plan);
  const owner = host.store.getTask(task.id, authority.principalKey);
  const execution = host.service.getEffectiveExecution(task.id, authority);
  if (
    !owner ||
    managerDigest(owner.task) !== managerDigest(task) ||
    managerDigest(owner.executionPlan) !== managerDigest(plan) ||
    task.executionGeneration !== plan.generation ||
    managerDigest(authority.durablePrincipal) !== managerDigest(owner.durablePrincipal)
  )
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  const ownerDigest = managerDigest(owner);
  const manager = host.store.requireManager(task.managerId, authority.principalKey).identity;
  const placement = managerPeerPlacement(manager);
  const assertCurrent = () => {
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    authority.assertScope(manager.scope);
    execution.assertCurrent();
    if (
      managerDigest(host.store.getTask(task.id, authority.principalKey)) !== ownerDigest ||
      managerPeerPlacement(
        host.store.requireManager(task.managerId, authority.principalKey).identity,
      ) !== placement
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    authority.assertCurrent();
    authority.signal?.throwIfAborted();
  };
  assertCurrent();
  return assertCurrent;
}

function managerPeerPlacement(value: ManagerIdentity) {
  return managerDigest([value.id, value.hostId, value.scope, value.agentId, value.workspaceId]);
}

/** Read actual content through current proof owners; an earlier generation's cache is no authority. */
export async function refreshManagerCurrentExecutionContent(
  task: ManagerTask,
  authority: ManagerAuthority,
  assertMetadata: () => void,
  ports: {
    hostId: string;
    readOutput(
      output: ManagerDeliverable,
      authority: ManagerAuthority,
      maxBytes: number,
      task: ManagerTask,
    ): Promise<{ assertCurrent(): void }>;
    readSources(ids: string[]): Promise<ManagerSourceEvidence[]>;
  },
): Promise<void> {
  const current = () => {
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    assertMetadata();
  };
  for (const output of task.deliverables.filter(
    (value) => value.hostId !== ports.hostId && value.availability === "available",
  )) {
    current();
    const fresh = await ports.readOutput(output, authority, Math.max(output.sizeBytes, 1), task);
    current();
    fresh.assertCurrent();
    current();
  }
  const sources = task.proposal.sources.filter((value) => value.hostId !== ports.hostId);
  if (sources.length) {
    current();
    const fresh = await ports.readSources(sources.map((source) => source.id));
    current();
    if (
      fresh.length !== sources.length ||
      new Set(fresh.map((evidence) => evidence.sourceId)).size !== sources.length
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    for (const source of sources) {
      const expected = task.proposal.sourceEvidence.find((value) => value.sourceId === source.id);
      const actual = fresh.find((value) => value.sourceId === source.id);
      if (
        !expected ||
        !actual ||
        managerSourceEvidenceDigest(actual) !== managerSourceEvidenceDigest(expected)
      )
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    }
  }
  current();
}

/** An actual observation keeps its native lifetime; only the owner proves Source CAS phase. */
export function captureManagerSourceAdaptationObservation(
  host: Host,
  input: { task: ManagerTask; plan: ManagerExecutionPlan },
  authority: ManagerAuthority,
  admission: ManagerAdaptationAdmission,
  observation: { assertCurrent(): void; assertObservationCurrent(): void },
) {
  if (typeof host.service.assertAdaptationMetadataCurrent !== "function")
    throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  const task = structuredClone(input.task);
  const plan = structuredClone(input.plan);
  const owner = host.store.getTask(task.id, authority.principalKey);
  if (!owner) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  if (managerDigest(authority.durablePrincipal) !== managerDigest(owner.durablePrincipal))
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  const manager = host.store.requireManager(task.managerId, authority.principalKey).identity;
  const placement = (value: typeof manager) =>
    managerDigest([value.id, value.hostId, value.scope, value.agentId, value.workspaceId]);
  const managerPlacement = placement(manager);
  const originalExecution = host.service.getEffectiveExecution(task.id, authority);
  assertManagerAdaptation(originalExecution.approvedEnvelope, plan);
  if (
    plan.generation !== originalExecution.execution.generation + 1 ||
    plan.previousOutputsDigest !== managerDigest(task.deliverables)
  )
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  const ownerDigest = managerDigest([
    owner.approvedEnvelope,
    owner.durablePrincipal,
    owner.authorityKey,
  ]);
  const assertMetadata = (actual: ManagerTask, expected: "before" | "applied") => {
    authority.signal?.throwIfAborted();
    authority.assertCurrent();
    authority.assertScope(manager.scope);
    if (
      placement(host.store.requireManager(task.managerId, authority.principalKey).identity) !==
      managerPlacement
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    if (host.service.assertAdaptationMetadataCurrent(admission, actual) !== expected)
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    const stored = host.store.getTask(task.id, authority.principalKey);
    if (
      actual.id !== task.id ||
      !stored ||
      managerDigest(stored.task) !== managerDigest(actual) ||
      managerDigest([stored.approvedEnvelope, stored.durablePrincipal, stored.authorityKey]) !==
        ownerDigest
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    if (expected === "before") {
      if (managerDigest(actual) !== managerDigest(task))
        throw new ManagerPeerError("MANAGER_PEER_REVOKED");
      originalExecution.assertCurrent();
    } else if (
      managerDigest(stored.executionPlan) !== managerDigest(plan) ||
      actual.executionGeneration !== plan.generation
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    authority.assertCurrent();
    authority.signal?.throwIfAborted();
  };
  const assertCurrent = () => {
    assertMetadata(task, "before");
    observation.assertCurrent();
    assertMetadata(task, "before");
  };
  const assertAppliedCurrent = (successor: ManagerTask) => {
    assertMetadata(successor, "applied");
    observation.assertObservationCurrent();
    assertMetadata(successor, "applied");
  };
  assertCurrent();
  return Object.freeze({ assertCurrent, assertAppliedCurrent });
}
