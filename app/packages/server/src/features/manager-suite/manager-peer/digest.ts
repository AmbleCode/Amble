import { createHash } from "node:crypto";
import {
  MANAGER_PEER_ENROLLMENT_BYTES,
  MANAGER_PEER_PAYLOAD_BYTES,
  ManagerPeerEnrollmentSchema,
  ManagerPeerPayloadSchema,
  type ManagerPeerEnrollment,
  type ManagerPeerPayload,
} from "@getpaseo/protocol/manager-peer";
import { ManagerPeerError } from "./errors.js";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .filter((key) => object[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export function managerPeerDigest(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}

export function assertManagerPeerBytes(value: unknown, maximum: number): void {
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > maximum)
    throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
}

export function managerPeerPayloadDigest(payload: ManagerPeerPayload): string {
  assertManagerPeerBytes(payload, MANAGER_PEER_PAYLOAD_BYTES);
  return managerPeerDigest(ManagerPeerPayloadSchema.parse(payload));
}

export function managerPeerEnvelopeDigest(enrollment: ManagerPeerEnrollment): string {
  assertManagerPeerBytes(enrollment, MANAGER_PEER_ENROLLMENT_BYTES);
  const parsed = ManagerPeerEnrollmentSchema.parse(enrollment);
  return managerPeerDigest({
    ...parsed,
    task: {
      ...parsed.task,
      proposal: {
        ...parsed.task.proposal,
        sourceEvidence: parsed.task.proposal.sourceEvidence.map(
          ({ readAt: _readAt, ...evidence }) => evidence,
        ),
      },
    },
  });
}

export function managerPeerResourcesDigest(enrollment: ManagerPeerEnrollment): string {
  const { proposal } = enrollment.task;
  return managerPeerDigest({
    projects: proposal.projects,
    sources: proposal.sources,
    manifestRevision: proposal.manifestRevision,
    sourceEvidence: proposal.sourceEvidence.map(({ readAt: _readAt, ...evidence }) => evidence),
    steps: proposal.steps,
    reviewer: proposal.reviewer,
    limits: proposal.limits,
    output: proposal.output,
    newProject: proposal.newProject,
  });
}
