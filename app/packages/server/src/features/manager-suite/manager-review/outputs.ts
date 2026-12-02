import type { ManagerDeliverable, ManagerSourceEvidence } from "@getpaseo/protocol/manager";
import { managerSourceEvidenceDigest } from "../manager-knowledge/index.js";
import { managerReviewDigest } from "./request.js";
import type { ManagerReviewInput, ManagerReviewPorts } from "./contracts.js";

export type ManagerReviewContentInput = Pick<ManagerReviewInput, "task" | "authority" | "signal"> &
  Partial<Pick<ManagerReviewInput, "producers">>;

export interface ManagerReviewOutputBytes {
  deliverable: ManagerDeliverable;
  bytes: Uint8Array;
}

export async function checkManagerReviewOutputs(
  ports: ManagerReviewPorts,
  input: ManagerReviewInput,
  current: () => Promise<void>,
): Promise<boolean> {
  return !!(await readManagerReviewOutputs(ports, input, current));
}

export async function readManagerReviewOutputs(
  ports: ManagerReviewPorts,
  input: ManagerReviewContentInput,
  current: () => Promise<void>,
): Promise<ManagerReviewOutputBytes[] | undefined> {
  if (!input.task.deliverables.length || input.task.deliverables.length > 100) return undefined;
  const files: ManagerReviewOutputBytes[] = [];
  let remainingBytes = 32 * 1024 * 1024;
  const identities = new Set<string>();
  for (const output of input.task.deliverables) {
    const identity = JSON.stringify([output.hostId, output.workspaceId, output.path]);
    if (identities.has(identity)) return undefined;
    identities.add(identity);
    const producer = input.producers?.find(
      (agent) =>
        agent.placement.agentId === output.agentId &&
        agent.placement.hostId === output.hostId &&
        agent.placement.projectId === output.projectId &&
        agent.placement.workspaceId === output.workspaceId,
    );
    const project = input.task.proposal.projects.some(
      (target) =>
        target.hostId === output.hostId &&
        target.projectId === output.projectId &&
        target.workspaceId === output.workspaceId,
    );
    const destination = input.task.proposal.output;
    const expected =
      (destination.hostId === output.hostId &&
        destination.projectId === output.projectId &&
        destination.workspaceId === output.workspaceId &&
        destination.path === output.path) ||
      input.task.proposal.steps.some(
        (step) =>
          step.hostId === output.hostId &&
          step.projectId === output.projectId &&
          step.workspaceId === output.workspaceId &&
          step.expectedOutputs.includes(output.path),
      );
    if (
      (input.producers && !producer) ||
      !project ||
      !expected ||
      output.availability !== "available" ||
      output.sizeBytes > remainingBytes ||
      output.sizeBytes > 16 * 1024 * 1024
    )
      return undefined;
    const file = await ports.readDeliverable(output, {
      maxBytes: Math.min(16 * 1024 * 1024, remainingBytes),
      authority: input.authority,
      signal: input.signal,
    });
    await current();
    if (
      file.bytes.length !== output.sizeBytes ||
      file.revision !== output.revision ||
      managerReviewDigest(file.bytes) !== output.digest
    )
      return undefined;
    remainingBytes -= file.bytes.length;
    files.push({ deliverable: output, bytes: Uint8Array.from(file.bytes) });
  }
  return files;
}

function completeEvidence(evidence: ManagerSourceEvidence): boolean {
  return (
    evidence.availability === "available" &&
    !!evidence.digest &&
    (evidence.revisionKind === "file"
      ? !!evidence.revision
      : evidence.revisionKind === "content-snapshot" && !!evidence.connectionGeneration)
  );
}

export async function checkManagerReviewSources(
  ports: ManagerReviewPorts,
  input: ManagerReviewContentInput,
  current: () => Promise<void>,
): Promise<boolean> {
  const previous = input.task.proposal.sourceEvidence;
  if (previous.length !== input.task.proposal.sources.length || !previous.every(completeEvidence))
    return false;
  for (const source of input.task.proposal.sources) {
    const matches = previous.filter(
      (evidence) =>
        evidence.sourceId === source.id &&
        evidence.hostId === source.hostId &&
        evidence.projectId === source.projectId &&
        evidence.workspaceId === source.workspaceId &&
        evidence.selectionRevision === source.selectionRevision,
    );
    if (matches.length !== 1) return false;
  }
  const actual = await ports.revalidateSources(input.task, input.authority);
  await current();
  if (
    actual.length !== previous.length ||
    new Set(actual.map((item) => item.sourceId)).size !== actual.length
  )
    return false;
  return previous.every((evidence) => {
    const fresh = actual.find((item) => item.sourceId === evidence.sourceId);
    return (
      !!fresh &&
      completeEvidence(fresh) &&
      managerSourceEvidenceDigest(fresh) === managerSourceEvidenceDigest(evidence)
    );
  });
}
