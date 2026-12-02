import { z } from "zod";
import {
  ManagerProposalEditSchema,
  type ManagerIdentity,
  type ManagerProposal,
  type ManagerProposalEdit,
  type ManagerTask,
} from "@getpaseo/protocol/manager";
import type { ManagerDatabase } from "./database.js";
import type { ManagerAuthority } from "./service.js";
import type { StoredManagerTask } from "./store.js";
import { ManagerDurablePrincipalSchema } from "./principal.js";
import { ManagerError } from "./errors.js";
import { managerDigest } from "./digest.js";

const Id = z.string().min(1).max(256);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const ReservationSchema = z
  .object({
    version: z.literal(1),
    id: Digest,
    managerId: Id,
    principalKey: Id,
    requestId: Id,
    draftDigest: Digest,
    reservationId: Id,
    proposal: ManagerProposalEditSchema,
  })
  .strict();
export type ManagerProjectReservation = z.infer<typeof ReservationSchema>;
const CreationSchema = z
  .object({
    version: z.literal(1),
    id: Digest,
    taskId: Id,
    managerId: Id,
    reservationId: Digest,
    proposalRevision: z.number().int().nonnegative(),
    proposalDigest: Digest,
    principal: ManagerDurablePrincipalSchema,
    state: z.enum(["reserved", "creating", "created", "uncertain"]),
  })
  .strict();
export type ManagerProjectCreation = z.infer<typeof CreationSchema>;
export interface ManagerProjectInput {
  task: ManagerTask;
  approved: ManagerProposal;
  reservation: ManagerProjectReservation;
  operationId: string;
}
export interface ManagerProjectPorts {
  /** Metadata only. Reserve real deterministic IDs through the existing project owner. */
  planNewProject(
    manager: ManagerIdentity,
    draft: ManagerProposalEdit,
    authority: ManagerAuthority,
  ): Promise<{
    proposal: ManagerProposalEdit;
    reservationId: string;
    assertCurrent(): void;
  }>;
  validatePlannedProject(
    input: {
      task?: ManagerTask;
      proposal: ManagerProposal;
      reservation: ManagerProjectReservation;
    },
    authority: ManagerAuthority,
    purpose: "propose" | "approve",
  ): Promise<{ assertCurrent(): void }>;
  /** Called at most once after immutable human approval and a durable creating reservation. */
  createApprovedProject(
    input: ManagerProjectInput,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void }>;
  /** Read only. Missing/unknown exact placement must never allocate a replacement. */
  inspectApprovedProject(
    input: ManagerProjectInput,
    authority: ManagerAuthority,
  ): Promise<{ assertCurrent(): void } | null>;
}

function assertFuture(manager: ManagerIdentity, proposal: ManagerProposalEdit): void {
  if (
    manager.scope.kind !== "host" ||
    !proposal.newProject ||
    proposal.output.hostId !== manager.hostId
  )
    throw new ManagerError("MANAGER_SCOPE_INVALID");
  const output = proposal.output;
  if (
    proposal.steps.some(
      (step) =>
        step.expectedOutputs.length > 0 &&
        (step.hostId !== output.hostId ||
          step.projectId !== output.projectId ||
          step.workspaceId !== output.workspaceId),
    )
  )
    throw new ManagerError("MANAGER_SCOPE_INVALID");
  if (
    !proposal.projects.some(
      (project) =>
        project.hostId === output.hostId &&
        project.projectId === output.projectId &&
        project.workspaceId === output.workspaceId &&
        project.name === proposal.newProject!.name,
    )
  )
    throw new ManagerError("MANAGER_SCOPE_INVALID");
}

/** Metadata and side-effect CAS only. Filesystem/Registry creation retains its existing owner. */
export class ManagerProjectCreationStore {
  constructor(private readonly database: ManagerDatabase) {}

  private read<T extends { id: string }>(kind: string, id: string, schema: z.ZodType<T>): T | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind=? AND id=?")
      .get(kind, id);
    if (!row) return null;
    try {
      const value = schema.parse(JSON.parse(String(row.body)));
      if (value.id !== id) throw new Error();
      return value;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }
  private write(kind: string, id: string, body: unknown): void {
    this.database
      .prepare(
        "INSERT INTO manager_records(kind,id,body) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body",
      )
      .run(kind, id, JSON.stringify(body));
  }
  get(id: string): ManagerProjectReservation | null {
    return this.read("project-plan", id, ReservationSchema);
  }
  find(
    managerId: string,
    principalKey: string,
    requestId: string,
  ): ManagerProjectReservation | null {
    return this.get(managerDigest([managerId, principalKey, requestId, "project-plan"]));
  }
  reserve(
    manager: ManagerIdentity,
    draft: ManagerProposalEdit,
    planned: { proposal: ManagerProposalEdit; reservationId: string },
    authority: ManagerAuthority,
  ): ManagerProjectReservation {
    assertFuture(manager, planned.proposal);
    const record = ReservationSchema.parse({
      version: 1,
      id: managerDigest([manager.id, authority.principalKey, authority.requestId, "project-plan"]),
      managerId: manager.id,
      principalKey: authority.principalKey,
      requestId: authority.requestId,
      draftDigest: managerDigest(draft),
      ...planned,
    });
    return this.database.transaction(() => {
      authority.assertCurrent();
      const previous = this.get(record.id);
      if (previous && managerDigest(previous) !== managerDigest(record))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (!previous) this.write("project-plan", record.id, record);
      return previous ?? record;
    });
  }
  require(
    id: string,
    managerId: string,
    principalKey: string,
    proposal: ManagerProposal,
  ): ManagerProjectReservation {
    const record = this.get(id);
    const placement = (value: ManagerProposalEdit) => ({
      projects: value.projects,
      output: value.output,
      newProject: value.newProject,
    });
    if (
      !record ||
      record.managerId !== managerId ||
      record.principalKey !== principalKey ||
      managerDigest(placement(record.proposal)) !== managerDigest(placement(proposal))
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    return record;
  }
  getCreation(id: string): ManagerProjectCreation | null {
    return this.read("project-creation", id, CreationSchema);
  }
  listCreations(): ManagerProjectCreation[] {
    return this.database
      .prepare("SELECT id FROM manager_records WHERE kind='project-creation'")
      .all()
      .map((row) => this.getCreation(String(row.id))!);
  }
  reserveCreation(record: StoredManagerTask): ManagerProjectCreation {
    const approved = record.task.approved;
    if (
      !approved ||
      !record.approvedEnvelope ||
      !record.durablePrincipal ||
      !record.projectReservationId ||
      approved.proposalRevision !== record.approvedEnvelope.revision ||
      approved.proposalDigest !== record.approvedEnvelope.digest ||
      managerDigest(record.task.proposal) !== managerDigest(record.approvedEnvelope) ||
      record.delegation ||
      ["cancelled", "failed", "uncertain"].includes(record.task.state)
    )
      throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
    this.require(
      record.projectReservationId,
      record.task.managerId,
      record.principalKey,
      record.approvedEnvelope,
    );
    const creation = CreationSchema.parse({
      version: 1,
      id: managerDigest([
        record.task.id,
        approved.proposalRevision,
        approved.proposalDigest,
        "project-creation",
      ]),
      taskId: record.task.id,
      managerId: record.task.managerId,
      reservationId: record.projectReservationId,
      proposalRevision: approved.proposalRevision,
      proposalDigest: approved.proposalDigest,
      principal: record.durablePrincipal,
      state: "reserved",
    });
    return this.database.transaction(() => {
      const previous = this.getCreation(creation.id);
      if (previous && managerDigest({ ...previous, state: "reserved" }) !== managerDigest(creation))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (!previous) this.write("project-creation", creation.id, creation);
      return previous ?? creation;
    });
  }
  begin(id: string, assertCurrent: () => void): boolean {
    return this.database.transaction(() => {
      assertCurrent();
      const record = this.getCreation(id);
      if (!record) throw new ManagerError("MANAGER_INVALID_REQUEST");
      if (record.state !== "reserved") return false;
      this.write("project-creation", id, CreationSchema.parse({ ...record, state: "creating" }));
      return true;
    });
  }
  finish(id: string, state: "created" | "uncertain", assertCurrent: () => void = () => {}): void {
    this.database.transaction(() => {
      assertCurrent();
      const record = this.getCreation(id);
      if (!record || !["creating", "uncertain", "created"].includes(record.state))
        throw new ManagerError("MANAGER_REVISION_CONFLICT");
      if (record.state === "created" && state === "uncertain") return;
      this.write("project-creation", id, CreationSchema.parse({ ...record, state }));
    });
  }
}
