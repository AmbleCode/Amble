import type {
  ManagerSelectedSource,
  ManagerSourceEvidence,
  ManagerTask,
  ManagerDeliverable,
} from "@getpaseo/protocol/manager";
import type { ManagerPeerBinding } from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerTaskAssociation } from "@getpaseo/protocol/manager-peer-evidence";
import { managerPeerDigest, ManagerPeerError } from "../manager-peer/index.js";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import { managerDeliverableId } from "../manager-host/index.js";

/** Enrollment alone does not mean the Target has associated a native task. This only selects reads. */
export function managerPeerHasObservedAssociation(
  binding: ManagerPeerBinding,
  observations: readonly {
    binding: ManagerPeerBinding;
    association: ManagerPeerTaskAssociation;
  }[],
): boolean {
  return observations.some(
    (observed) =>
      managerPeerDigest(observed.binding) === managerPeerDigest(binding) &&
      observed.association.aliasTargetTaskId === binding.targetTaskId &&
      observed.association.coreTaskId === binding.targetTaskId &&
      observed.association.sourceTaskId === binding.sourceTaskId &&
      observed.association.sourceProposalRevision === binding.proposalRevision &&
      observed.association.sourceProposalDigest === binding.proposalDigest &&
      observed.association.sourceEnvelopeDigest === binding.envelopeDigest,
  );
}

export interface ManagerPeerSourceCapture {
  evidence: ManagerSourceEvidence;
  sourceDigest: string;
  assertCurrent(): void;
}
export function assertManagerPeerSourceCapture(
  source: ManagerSelectedSource,
  evidence: ManagerSourceEvidence,
  captured: ManagerPeerSourceCapture | undefined,
) {
  if (
    !captured ||
    captured.sourceDigest !== managerPeerDigest(source) ||
    managerSourceEvidenceDigest(captured.evidence) !== managerSourceEvidenceDigest(evidence)
  )
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  captured.assertCurrent();
}

export interface ManagerPeerFileReference {
  hostId: string;
  projectId: string;
  workspaceId: string;
  path: string;
}
export function managerPeerOutputCacheKey(task: ManagerTask, ref: ManagerPeerFileReference) {
  return managerPeerDigest([
    task.id,
    task.proposal.digest,
    ref.hostId,
    ref.projectId,
    ref.workspaceId,
    ref.path,
  ]);
}
export function assertManagerPeerOutputAllocation(
  task: ManagerTask | undefined,
  ref: ManagerPeerFileReference,
): asserts task is ManagerTask {
  if (
    !task ||
    ![
      ...task.proposal.steps.flatMap((step) =>
        step.expectedOutputs.map((path) => ({ ...step, path })),
      ),
      task.proposal.output,
    ].some(
      (output) =>
        output.hostId === ref.hostId &&
        output.projectId === ref.projectId &&
        output.workspaceId === ref.workspaceId &&
        output.path === ref.path,
    )
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
}
export interface ManagerPeerOutputCapture {
  bytes: Uint8Array;
  revision: string;
  binding: ManagerPeerBinding;
  assertCurrent(): void;
}
export function assertManagerPeerOutputCapture(
  captured: ManagerPeerOutputCapture | undefined,
  binding: ManagerPeerBinding,
  maxBytes: number,
) {
  if (
    !captured ||
    captured.bytes.length > maxBytes ||
    managerPeerDigest(captured.binding) !== managerPeerDigest(binding)
  )
    throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  captured.assertCurrent();
  return captured;
}

export function assertManagerPeerOutputMetadata(
  task: ManagerTask,
  output: ManagerDeliverable,
  captured:
    | {
        binding: ManagerPeerBinding;
        deliverables: ManagerDeliverable[];
        assertCurrent(): void;
      }
    | undefined,
) {
  assertManagerPeerOutputAllocation(task, output);
  if (
    !captured ||
    captured.binding.sourceTaskId !== task.id ||
    captured.binding.proposalDigest !== task.proposal.digest ||
    output.id !== managerDeliverableId(task.id, output) ||
    !captured.deliverables.some((actual) => {
      const { id: _actualId, ...actualContent } = actual;
      const { id: _sourceId, ...sourceContent } = output;
      return (
        actual.id === managerDeliverableId(captured.binding.targetTaskId, actual) &&
        managerPeerDigest(actualContent) === managerPeerDigest(sourceContent)
      );
    })
  )
    throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  captured.assertCurrent();
}
