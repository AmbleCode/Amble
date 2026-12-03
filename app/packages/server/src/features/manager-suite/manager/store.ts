import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  ManagerIdentitySchema,
  ManagerPlacementSchema,
  ManagerScopeSchema,
  ManagerSpecialistSchema,
  ManagerTaskSchema,
  ManagerTeamEditSchema,
  ManagerTeamSchema,
  type ManagerIdentity,
  type ManagerProjectContext,
  type ManagerPlacement,
  type ManagerScope,
  type ManagerTask,
  type ManagerTeam,
  type ManagerTeamEdit,
} from "@getpaseo/protocol/manager";
import { ManagerDatabase } from "./database.js";
import { managerDigest } from "./digest.js";
import { ManagerError } from "./errors.js";
import { ManagerDurablePrincipalSchema } from "./principal.js";
import { ManagerExecutionStore } from "./execution-store.js";
import { ManagerProjectContextStore } from "./context-store.js";
import { ManagerDelegationSchema } from "./delegation.js";
import { ManagerRemoteExecutionStore } from "./remote-execution.js";
import { ManagerProjectCreationStore } from "./project-creation.js";
import { ManagerSuspensionStore } from "./suspension-store.js";
import { ManagerExecutionPlanSchema } from "./execution-plan/index.js";
import {
  ManagerSourceTerminalSchema,
  sealManagerSourceTerminal,
  assertManagerSourceTerminal,
  type ManagerSourceTerminal,
} from "./source-terminal/index.js";
import { managerEffectiveExecution } from "./effective-execution.js";

const Id = z.string().min(1).max(256);
const Revision = z.number().int().nonnegative();
const ResolutionSchema = z
  .object({
    version: z.literal(1),
    managerId: Id,
    hostId: Id,
    scope: ManagerScopeSchema,
    principalKey: Id,
    state: z.enum(["reserved", "allocating", "resolved", "uncertain"]),
    revision: Revision,
    identity: ManagerIdentitySchema.optional(),
  })
  .strict();
export type ManagerResolution = z.infer<typeof ResolutionSchema>;
const ManagerRecordSchema = z
  .object({
    version: z.literal(1),
    identity: ManagerIdentitySchema,
    principalKey: Id,
    revision: Revision,
  })
  .strict();
export type StoredManager = z.infer<typeof ManagerRecordSchema>;
const TeamRecordSchema = z
  .object({
    version: z.literal(1),
    principalKey: Id,
    managerIds: z.array(Id),
    team: ManagerTeamSchema,
  })
  .strict();
const SpecialistRecordSchema = z
  .object({
    version: z.literal(1),
    principalKey: Id,
    specialist: ManagerSpecialistSchema,
    conversations: z.record(Id, z.object({ provider: Id, nativeId: Id }).strict()),
  })
  .strict();
export const TaskRecordSchema = z
  .object({
    version: z.literal(1),
    principalKey: Id,
    task: ManagerTaskSchema,
    // Private host-owned evidence; never included in a public snapshot.
    approvedEnvelope: ManagerTaskSchema.shape.proposal.optional(),
    authorityKey: Id.optional(),
    durablePrincipal: ManagerDurablePrincipalSchema.optional(),
    delegation: ManagerDelegationSchema.optional(),
    projectReservationId: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    executionPlan: ManagerExecutionPlanSchema.optional(),
    repairContentDigest: z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .optional(),
  })
  .strict();
export type StoredManagerTask = z.infer<typeof TaskRecordSchema>;
export interface ConversationBinding {
  provider: string;
  nativeId: string;
}
export interface ManagerMutation {
  managerId: string;
  principalKey: string;
  requestId: string;
  assertCurrent?: () => void;
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ManagerError("MANAGER_STORAGE_FAILED");
  return result.data;
}
function same(left: unknown, right: unknown): boolean {
  return managerDigest(left) === managerDigest(right);
}
function fixedPlacement(placement: ManagerPlacement): ManagerPlacement {
  const result = { ...placement };
  delete result.availability;
  return result;
}
function validatePlacements(
  member: ManagerTeam["members"][number],
  previous?: ManagerTeam["members"][number],
): void {
  if (
    new Set(member.placements.map((placement) => placement.agentId)).size !==
    member.placements.length
  )
    throw new ManagerError("MANAGER_INVALID_REQUEST");
  for (const old of previous?.placements ?? []) {
    const retained = member.placements.find((placement) => placement.agentId === old.agentId);
    if (!retained || !same(retained, old)) throw new ManagerError("MANAGER_SCOPE_INVALID");
  }
  for (const placement of member.placements) {
    if (!placement.predecessorAgentId) continue;
    const predecessor = member.placements.find(
      (item) => item.agentId === placement.predecessorAgentId,
    );
    if (
      !predecessor ||
      predecessor.agentId === placement.agentId ||
      predecessor.hostId !== placement.hostId ||
      predecessor.projectId !== placement.projectId ||
      predecessor.workspaceId !== placement.workspaceId
    )
      throw new ManagerError("MANAGER_SCOPE_INVALID");
  }
}
function validateTaskChange(
  task: ManagerTask,
  previous: StoredManagerTask | null,
  managerId: string,
  changedProposal: boolean,
): void {
  if (previous && previous.task.managerId !== managerId)
    throw new ManagerError("MANAGER_SCOPE_INVALID");
  if (changedProposal && previous && task.proposal.revision <= previous.task.proposal.revision)
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
  if (previous && task.resultRevision < previous.task.resultRevision)
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
  if (
    task.approved &&
    (task.approved.proposalRevision !== task.proposal.revision ||
      task.approved.proposalDigest !== task.proposal.digest)
  )
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
  if (
    previous?.task.approved &&
    task.approved &&
    !changedProposal &&
    !same(previous.task.approved, task.approved)
  )
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
  if (
    previous &&
    !same(previous.task.deliverables, task.deliverables) &&
    task.resultRevision <= previous.task.resultRevision
  )
    throw new ManagerError("MANAGER_REVISION_CONFLICT");
}
function checkRevision(actual: number | undefined, expected: number | undefined): void {
  if (actual !== expected) throw new ManagerError("MANAGER_REVISION_CONFLICT");
}

/** Durable identities and metadata. Allocation, grants and execution remain injected owners. */
export class ManagerStore {
  private readonly database: ManagerDatabase;
  readonly execution: ManagerExecutionStore;
  readonly contexts: ManagerProjectContextStore;
  readonly remote: ManagerRemoteExecutionStore;
  readonly projects: ManagerProjectCreationStore;
  readonly suspensions: ManagerSuspensionStore;

  constructor(
    file: string,
    readonly hostId: string,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {
    Id.parse(hostId);
    this.database = new ManagerDatabase(file);
    this.suspensions = new ManagerSuspensionStore(this.database);
    this.projects = new ManagerProjectCreationStore(this.database);
    this.remote = new ManagerRemoteExecutionStore(this.database, (id, principalKey) =>
      this.getTask(id, principalKey),
    );
    this.execution = new ManagerExecutionStore(
      this.database,
      (id, principalKey) => this.getTask(id, principalKey),
      (id, principalKey) => this.requireManager(id, principalKey),
      (attemptId, principalKey) =>
        this.remote
          .list()
          .find(
            (record) =>
              record.role === "reviewer" &&
              record.requestId === attemptId &&
              record.principal.principalKey === principalKey,
          )?.inspectionReceipt ?? null,
    );
    this.contexts = new ManagerProjectContextStore(
      this.database,
      (id, principalKey) => this.requireManager(id, principalKey),
      (id, principalKey) => this.bump(id, principalKey),
    );
    try {
      this.database.transaction(() => {
        const host = this.read("host", "identity", z.object({ hostId: Id }).strict());
        if (host && host.hostId !== hostId) throw new ManagerError("MANAGER_STORAGE_FAILED");
        if (!host) this.write("host", "identity", { hostId });
      });
    } catch (error) {
      this.database.close();
      throw error;
    }
  }

  close(): void {
    this.database.close();
  }

  listProjectContexts(managerId: string, principalKey: string): ManagerProjectContext[] {
    return this.contexts.list(managerId, principalKey);
  }

  getProjectContext(
    managerId: string,
    placement: Pick<ManagerProjectContext, "hostId" | "projectId" | "workspaceId">,
    principalKey: string,
  ): ManagerProjectContext | null {
    return this.contexts.get(managerId, placement, principalKey);
  }

  getSourceManifestDigest(managerId: string, principalKey: string): string {
    return this.contexts.manifestDigest(managerId, principalKey);
  }

  /** Read-only project metadata; allocates no Manager, conversation, task or authority. */
  getExistingProjectContext(
    placement: Pick<ManagerProjectContext, "hostId" | "projectId" | "workspaceId">,
    principalKey: string,
  ): ManagerProjectContext | null {
    return this.contexts.getExisting(placement, principalKey);
  }

  private read<T>(kind: string, id: string, schema: z.ZodType<T>): T | null {
    const row = this.database
      .prepare("SELECT body FROM manager_records WHERE kind=? AND id=?")
      .get(kind, id);
    if (!row) return null;
    try {
      return parse(schema, JSON.parse(String(row.body)));
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  private write(kind: string, id: string, value: unknown): void {
    this.database
      .prepare(`INSERT INTO manager_records(kind,id,body) VALUES(?,?,?)
      ON CONFLICT(kind,id) DO UPDATE SET body=excluded.body`)
      .run(kind, id, JSON.stringify(value));
  }

  private request<T>(
    mutation: ManagerMutation,
    operation: unknown,
    schema: z.ZodType<T>,
    apply: () => T,
  ): T {
    Id.parse(mutation.requestId);
    const identity = managerDigest([mutation.principalKey, mutation.requestId]);
    const digest = managerDigest(operation);
    return this.database.transaction(() => {
      mutation.assertCurrent?.();
      this.requireManager(mutation.managerId, mutation.principalKey);
      const saved = this.database
        .prepare("SELECT digest,body FROM manager_requests WHERE identity=?")
        .get(identity);
      if (saved) {
        if (saved.digest !== digest) throw new ManagerError("MANAGER_INVALID_REQUEST");
        try {
          return parse(schema, JSON.parse(String(saved.body)));
        } catch {
          throw new ManagerError("MANAGER_STORAGE_FAILED");
        }
      }
      const result = apply();
      mutation.assertCurrent?.();
      this.database
        .prepare("INSERT INTO manager_requests(identity,digest,body) VALUES(?,?,?)")
        .run(identity, digest, JSON.stringify(result));
      this.bump(mutation.managerId, mutation.principalKey);
      return result;
    });
  }

  private bump(managerId: string, principalKey: string): void {
    const record = this.requireManager(managerId, principalKey);
    this.write("manager", managerId, { ...record, revision: record.revision + 1 });
  }

  getManager(id: string): StoredManager | null {
    const record = this.read("manager", id, ManagerRecordSchema);
    if (record && (record.identity.id !== id || record.identity.hostId !== this.hostId))
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    return record;
  }

  requireManager(id: string, principalKey: string): StoredManager {
    const record = this.getManager(id);
    if (!record || record.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record;
  }

  resolutionKey(scope: ManagerScope): string {
    return managerDigest({ hostId: this.hostId, scope: ManagerScopeSchema.parse(scope) });
  }

  getResolution(scope: ManagerScope): ManagerResolution | null {
    const row = this.database
      .prepare("SELECT body FROM manager_resolutions WHERE identity=?")
      .get(this.resolutionKey(scope));
    if (!row) return null;
    try {
      const record = parse(ResolutionSchema, JSON.parse(String(row.body)));
      if (
        record.hostId !== this.hostId ||
        !same(record.scope, scope) ||
        (record.identity &&
          (record.identity.id !== record.managerId || !same(record.identity.scope, scope)))
      )
        throw new Error();
      return record;
    } catch {
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    }
  }

  reserveResolution(
    scope: ManagerScope,
    principalKey: string,
  ): { record: ManagerResolution; fresh: boolean } {
    ManagerScopeSchema.parse(scope);
    Id.parse(principalKey);
    return this.database.transaction(() => {
      const previous = this.getResolution(scope);
      if (previous) {
        if (previous.principalKey !== principalKey) throw new ManagerError("MANAGER_ACCESS_DENIED");
        return { record: previous, fresh: false };
      }
      const record: ManagerResolution = {
        version: 1,
        managerId: randomUUID(),
        hostId: this.hostId,
        scope,
        principalKey,
        state: "reserved",
        revision: 0,
      };
      this.saveResolution(record);
      return { record, fresh: true };
    });
  }

  private saveResolution(record: ManagerResolution): void {
    const parsed = parse(ResolutionSchema, record);
    this.database
      .prepare(`INSERT INTO manager_resolutions(identity,body) VALUES(?,?)
      ON CONFLICT(identity) DO UPDATE SET body=excluded.body`)
      .run(this.resolutionKey(parsed.scope), JSON.stringify(parsed));
  }

  beginResolution(record: ManagerResolution): ManagerResolution {
    return this.database.transaction(() => {
      const current = this.getResolution(record.scope);
      if (
        !current ||
        current.managerId !== record.managerId ||
        current.principalKey !== record.principalKey
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      checkRevision(current.revision, record.revision);
      if (current.state !== "reserved") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      const next = { ...current, revision: current.revision + 1, state: "allocating" as const };
      this.saveResolution(next);
      return next;
    });
  }

  bindResolution(
    record: ManagerResolution,
    anchor: { agentId: string; workspaceId: string },
  ): ManagerIdentity {
    return this.database.transaction(() => {
      const current = this.getResolution(record.scope);
      if (
        !current ||
        current.managerId !== record.managerId ||
        current.principalKey !== record.principalKey
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      const identity = ManagerIdentitySchema.parse({
        id: current.managerId,
        hostId: this.hostId,
        scope: current.scope,
        ...anchor,
      });
      if (
        current.scope.kind === "project" &&
        (identity.agentId !== current.scope.agentId ||
          identity.workspaceId !== current.scope.workspaceId)
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
      if (current.state === "resolved") {
        if (!same(current.identity, identity)) throw new ManagerError("MANAGER_SCOPE_INVALID");
        return identity;
      }
      checkRevision(current.revision, record.revision);
      if (current.state !== "allocating") throw new ManagerError("MANAGER_EXECUTION_UNCERTAIN");
      this.write(
        "manager",
        identity.id,
        parse(ManagerRecordSchema, {
          version: 1,
          identity,
          principalKey: current.principalKey,
          revision: 0,
        }),
      );
      this.saveResolution({
        ...current,
        state: "resolved",
        identity,
        revision: current.revision + 1,
      });
      return identity;
    });
  }

  markResolutionUncertain(record: ManagerResolution): void {
    this.database.transaction(() => {
      const current = this.getResolution(record.scope);
      if (current?.managerId === record.managerId && current.state === "allocating")
        this.saveResolution({ ...current, state: "uncertain", revision: current.revision + 1 });
    });
  }

  getTeam(id: string, principalKey: string): ManagerTeam | null {
    const record = this.read("team", id, TeamRecordSchema);
    if (record && (record.team.id !== id || record.principalKey !== principalKey))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record?.team ?? null;
  }

  saveTeam(
    input: ManagerMutation & {
      team: ManagerTeamEdit;
      expectedRevision?: number;
      conversations?: Record<string, ConversationBinding>;
    },
  ): ManagerTeam {
    const edit = ManagerTeamEditSchema.parse(input.team);
    edit.members = edit.members.map((member) => ({
      ...member,
      placements: member.placements.map(fixedPlacement),
    }));
    return this.request(
      input,
      {
        action: "saveTeam",
        managerId: input.managerId,
        team: edit,
        expectedRevision: input.expectedRevision,
        conversations: input.conversations,
      },
      ManagerTeamSchema,
      () => {
        const previous = this.read("team", edit.id, TeamRecordSchema);
        if (previous?.principalKey && previous.principalKey !== input.principalKey)
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        checkRevision(previous?.team.revision, input.expectedRevision);
        if (new Set(edit.members.map((member) => member.id)).size !== edit.members.length)
          throw new ManagerError("MANAGER_INVALID_REQUEST");
        for (const member of edit.members)
          this.retainSpecialist(member, input.principalKey, input.conversations ?? {}, edit.id);
        const now = this.now();
        const team = ManagerTeamSchema.parse({
          ...edit,
          revision: (previous?.team.revision ?? -1) + 1,
          createdAt: previous?.team.createdAt ?? now,
          updatedAt: now,
        });
        this.write(
          "team",
          team.id,
          parse(TeamRecordSchema, {
            version: 1,
            principalKey: input.principalKey,
            managerIds: [...new Set([...(previous?.managerIds ?? []), input.managerId])],
            team,
          }),
        );
        return team;
      },
    );
  }

  private retainSpecialist(
    member: ManagerTeam["members"][number],
    principalKey: string,
    conversations: Record<string, ConversationBinding>,
    teamId: string,
  ): void {
    const previous = this.read("specialist", member.id, SpecialistRecordSchema);
    if (previous?.principalKey && previous.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    validatePlacements(member, previous?.specialist);
    this.assertExclusiveConversations(member);
    for (const placement of member.placements) {
      const oldBinding = previous?.conversations[placement.agentId];
      if (
        oldBinding &&
        conversations[placement.agentId] &&
        !same(oldBinding, conversations[placement.agentId])
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
    }
    this.write(
      "specialist",
      member.id,
      parse(SpecialistRecordSchema, {
        version: 1,
        principalKey,
        specialist: member,
        conversations: {
          ...previous?.conversations,
          ...Object.fromEntries(
            member.placements
              .filter((placement) => conversations[placement.agentId])
              .map((placement) => [placement.agentId, conversations[placement.agentId]]),
          ),
        },
      }),
    );
    if (previous && !same(previous.specialist, member))
      this.updateReferencingTeams(member, principalKey, teamId);
  }

  private assertExclusiveConversations(member: ManagerTeam["members"][number]): void {
    for (const row of this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='specialist'")
      .all()) {
      const other = parse(SpecialistRecordSchema, JSON.parse(String(row.body)));
      if (other.specialist.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
      if (
        other.specialist.id !== member.id &&
        other.specialist.placements.some((old) =>
          member.placements.some(
            (next) => old.hostId === next.hostId && old.agentId === next.agentId,
          ),
        )
      )
        throw new ManagerError("MANAGER_SCOPE_INVALID");
    }
  }

  private updateReferencingTeams(
    member: ManagerTeam["members"][number],
    principalKey: string,
    exceptId: string,
  ): void {
    for (const row of this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='team' AND id<>?")
      .all(exceptId)) {
      const record = parse(TeamRecordSchema, JSON.parse(String(row.body)));
      if (record.team.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
      if (!record.team.members.some((item) => item.id === member.id)) continue;
      if (record.principalKey !== principalKey) throw new ManagerError("MANAGER_ACCESS_DENIED");
      const team = ManagerTeamSchema.parse({
        ...record.team,
        revision: record.team.revision + 1,
        updatedAt: this.now(),
        members: record.team.members.map((item) => (item.id === member.id ? member : item)),
      });
      this.write("team", team.id, { ...record, team });
      for (const managerId of record.managerIds) this.bump(managerId, principalKey);
    }
  }

  getSpecialist(id: string, principalKey: string): ManagerTeam["members"][number] | null {
    const record = this.read("specialist", id, SpecialistRecordSchema);
    if (record && record.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record?.specialist ?? null;
  }

  getConversationBinding(
    specialistId: string,
    agentId: string,
    principalKey: string,
  ): ConversationBinding | null {
    const record = this.read("specialist", specialistId, SpecialistRecordSchema);
    if (record && record.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record?.conversations[agentId] ?? null;
  }

  /** Called only with a real correlated native initialization/turn receipt. */
  bindConversation(
    specialistId: string,
    agentId: string,
    binding: ConversationBinding,
    principalKey: string,
  ): void {
    this.database.transaction(() => {
      const record = this.read("specialist", specialistId, SpecialistRecordSchema);
      if (
        !record ||
        record.principalKey !== principalKey ||
        !record.specialist.placements.some((item) => item.agentId === agentId)
      )
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      const old = record.conversations[agentId];
      if (old && !same(old, binding)) throw new ManagerError("MANAGER_PLACEMENT_CHANGED");
      record.conversations[agentId] = binding;
      this.write("specialist", specialistId, parse(SpecialistRecordSchema, record));
    });
  }

  getTask(id: string, principalKey: string): StoredManagerTask | null {
    const record = this.read("task", id, TaskRecordSchema);
    if (record && (record.task.id !== id || record.principalKey !== principalKey))
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    return record;
  }

  /** Host restore inventory only; each continuation still restores its exact approval issuer. */
  listApprovedProjectTasks(): StoredManagerTask[] {
    return this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='task'")
      .all()
      .map((row) => {
        const record = parse(TaskRecordSchema, JSON.parse(String(row.body)));
        if (record.task.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
        return record;
      })
      .filter((record) =>
        Boolean(
          record.task.proposal.newProject && record.task.approved && record.projectReservationId,
        ),
      );
  }

  /** Read-only approval inventory before a peer dispatch reservation; never grants peer authority. */
  listApprovedPeerTasks(): StoredManagerTask[] {
    return this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='task'")
      .all()
      .map((row) => {
        const record = parse(TaskRecordSchema, JSON.parse(String(row.body)));
        if (record.task.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
        return record;
      })
      .filter((record) => {
        const { task, approvedEnvelope, durablePrincipal, authorityKey } = record;
        if (
          record.delegation ||
          !task.approved ||
          !approvedEnvelope ||
          !durablePrincipal ||
          ["cancelled", "failed", "complete"].includes(task.state) ||
          durablePrincipal.principalKey !== record.principalKey ||
          authorityKey !== durablePrincipal.authorityKey ||
          task.approved.proposalRevision !== approvedEnvelope.revision ||
          task.approved.proposalDigest !== approvedEnvelope.digest ||
          managerDigest(task.proposal) !== managerDigest(approvedEnvelope)
        )
          return false;
        const { digest, ...approvedBody } = approvedEnvelope;
        if (managerDigest(approvedBody) !== digest) return false;
        return [
          ...approvedEnvelope.steps,
          approvedEnvelope.reviewer,
          ...approvedEnvelope.sources,
        ].some((target) => target.hostId !== this.hostId);
      });
  }

  /** Daemon lifetime inventory only. Invalid approved references require inspection, never execution authority. */
  listApprovedBackgroundTasks(): StoredManagerTask[] {
    const records: StoredManagerTask[] = [];
    for (const row of this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='task'")
      .all()) {
      const record = parse(TaskRecordSchema, JSON.parse(String(row.body)));
      if (record.task.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
      const { task, approvedEnvelope, durablePrincipal, authorityKey } = record;
      if (!task.approved || ["complete", "cancelled", "failed"].includes(task.state)) continue;
      const manager = this.getManager(task.managerId);
      if (
        !approvedEnvelope ||
        !durablePrincipal ||
        !authorityKey ||
        !manager ||
        manager.principalKey !== record.principalKey ||
        durablePrincipal.principalKey !== record.principalKey ||
        authorityKey !== durablePrincipal.authorityKey ||
        task.approved.proposalRevision !== approvedEnvelope.revision ||
        task.approved.proposalDigest !== approvedEnvelope.digest ||
        managerDigest(task.proposal) !== managerDigest(approvedEnvelope)
      )
        throw new ManagerError("MANAGER_STORAGE_FAILED");
      const { digest, ...body } = approvedEnvelope;
      if (managerDigest(body) !== digest) throw new ManagerError("MANAGER_STORAGE_FAILED");
      records.push(record);
    }
    return records;
  }

  findManagerForAgent(agentId: string, principalKey: string): ManagerIdentity | null {
    for (const row of this.database
      .prepare("SELECT id,body FROM manager_records WHERE kind='manager'")
      .all()) {
      const record = parse(ManagerRecordSchema, JSON.parse(String(row.body)));
      if (record.identity.id !== row.id) throw new ManagerError("MANAGER_STORAGE_FAILED");
      if (record.principalKey === principalKey && record.identity.agentId === agentId)
        return record.identity;
    }
    return null;
  }

  getReviewInspectionReceipt(attemptId: string, principalKey: string) {
    return this.execution.getReviewInspectionReceipt(attemptId, principalKey);
  }

  getExecutionWitness(queueTaskId: string, messageId: string, principalKey: string) {
    return this.execution.getExecutionWitness(queueTaskId, messageId, principalKey);
  }
  getExecutionFailureReceipt(queueTaskId: string, messageId: string, principalKey: string) {
    return this.execution.getExecutionFailureReceipt(queueTaskId, messageId, principalKey);
  }

  /** Current task receipt only. Historical terminal metadata never authorizes a new run. */
  getSourceTerminal(taskId: string, principalKey: string): ManagerSourceTerminal | null {
    const stored = this.getTask(taskId, principalKey);
    if (!stored) throw new ManagerError("MANAGER_INVALID_REQUEST");
    const receipt = this.read("source-terminal", taskId, ManagerSourceTerminalSchema);
    if (!receipt) return null;
    if (!stored.durablePrincipal || !stored.approvedEnvelope || stored.delegation)
      throw new ManagerError("MANAGER_RESULT_STALE");
    const { identity } = this.requireManager(stored.task.managerId, principalKey);
    assertManagerSourceTerminal(receipt, {
      manager: identity,
      task: stored.task,
      principal: stored.durablePrincipal,
      approvedEnvelope: stored.approvedEnvelope,
      execution: managerEffectiveExecution(stored).execution,
      outcome:
        receipt.terminal.kind === "completed"
          ? this.execution.getOutcomeWitness(receipt.terminal.outcomeMessageId, principalKey)
          : null,
    });
    return receipt;
  }

  /** The actual terminal CAS owns the receipt. Callers cannot supply a receipt or successor row. */
  finalizeSourceTask(
    previous: StoredManagerTask,
    requestId: string,
    state: "complete" | "cancelled",
    assertCurrent: () => void,
    assertNativeCurrent: () => void,
  ): ManagerTask {
    if (typeof assertCurrent !== "function" || typeof assertNativeCurrent !== "function")
      throw new ManagerError("MANAGER_UNAVAILABLE");
    return this.request(
      {
        managerId: previous.task.managerId,
        principalKey: previous.principalKey,
        requestId,
        assertCurrent,
      },
      {
        action: "source-terminal",
        taskId: previous.task.id,
        revision: previous.task.revision,
        state,
      },
      ManagerTaskSchema,
      () => {
        const current = this.getTask(previous.task.id, previous.principalKey);
        if (!current || !same(current, previous))
          throw new ManagerError("MANAGER_REVISION_CONFLICT");
        if (
          current.delegation ||
          !current.durablePrincipal ||
          !current.approvedEnvelope ||
          current.authorityKey !== current.durablePrincipal.authorityKey ||
          ["complete", "cancelled", "failed", "uncertain"].includes(current.task.state)
        )
          throw new ManagerError("MANAGER_APPROVAL_REQUIRED");
        const { identity } = this.requireManager(current.task.managerId, current.principalKey);
        const execution = managerEffectiveExecution(current).execution;
        const outcome = state === "complete" ? this.terminalOutcome(current) : null;
        // This is the last native/file/source fence before the synchronous provisional write.
        // The post-write actor fence and exact receipt validation run inside this transaction.
        assertNativeCurrent();
        assertCurrent();
        const task = ManagerTaskSchema.parse({
          ...current.task,
          state,
          revision: current.task.revision + 1,
          updatedAt: this.now(),
        });
        const receipt = sealManagerSourceTerminal({
          version: 1,
          taskId: task.id,
          managerId: identity.id,
          hostId: this.hostId,
          principal: current.durablePrincipal,
          proposalRevision: current.approvedEnvelope.revision,
          proposalDigest: current.approvedEnvelope.digest,
          execution,
          taskRevisionBefore: current.task.revision,
          taskRevisionAfter: task.revision,
          recordedAt: task.updatedAt,
          terminal: outcome
            ? {
                kind: "completed",
                resultRevision: outcome.resultRevision,
                reviewDigest: outcome.reviewDigest,
                inspectionDigest: outcome.inspectionDigest,
                outcomeMessageId: outcome.messageId,
                outcomeWitness: outcome.witness!,
              }
            : {
                kind: "cancelled",
                resultRevision: task.resultRevision,
                ...(task.review ? { lastReviewDigest: managerDigest(task.review) } : {}),
              },
        });
        assertManagerSourceTerminal(receipt, {
          manager: identity,
          task,
          principal: current.durablePrincipal,
          approvedEnvelope: current.approvedEnvelope,
          execution,
          outcome,
        });
        const successor = { ...current, task };
        const history = { version: 1, receipt, owner: successor, manager: identity };
        const old = this.database
          .prepare("SELECT body FROM manager_records WHERE kind='source-terminal-history' AND id=?")
          .get(receipt.id);
        if (old && !same(JSON.parse(String(old.body)), history))
          throw new ManagerError("MANAGER_RESULT_STALE");
        this.write("task", task.id, successor);
        if (!old) this.write("source-terminal-history", receipt.id, history);
        this.write("source-terminal", task.id, receipt);
        // Re-read the real provisional row and private journal, rather than validating supplied metadata alone.
        if (!same(this.getSourceTerminal(task.id, current.principalKey), receipt))
          throw new ManagerError("MANAGER_RESULT_STALE");
        return task;
      },
    );
  }

  private terminalOutcome(current: StoredManagerTask) {
    const review = current.task.review;
    const inspection = review
      ? this.execution.getReviewInspectionReceipt(review.attemptId, current.principalKey)
      : null;
    if (review?.status !== "passed" || !inspection)
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    const messageId = `manager:${managerDigest([
      current.task.id,
      current.task.proposal.digest,
      current.task.resultRevision,
      managerDigest(review),
      inspection.inspectionDigest,
      "outcome",
    ])}`;
    const outcome = this.execution.getOutcomeWitness(messageId, current.principalKey);
    if (outcome?.state !== "completed" || !outcome.witness)
      throw new ManagerError("MANAGER_REVIEW_REQUIRED");
    return outcome;
  }

  /** Host-internal metadata persistence; does not admit a task, approve it or dispatch work. */
  saveTask(
    input: ManagerMutation & {
      task: ManagerTask;
      expectedRevision?: number;
      authorityKey?: string;
    },
  ): ManagerTask {
    const task = ManagerTaskSchema.parse(input.task);
    if (task.managerId !== input.managerId) throw new ManagerError("MANAGER_SCOPE_INVALID");
    return this.request(
      input,
      {
        action: "saveTask",
        managerId: input.managerId,
        task,
        expectedRevision: input.expectedRevision,
        authorityKey: input.authorityKey,
      },
      ManagerTaskSchema,
      () => {
        const previous = this.getTask(task.id, input.principalKey);
        checkRevision(previous?.task.revision, input.expectedRevision);
        const changedProposal = Boolean(previous && !same(previous.task.proposal, task.proposal));
        if (previous?.delegation && changedProposal)
          throw new ManagerError("MANAGER_ACCESS_DENIED");
        validateTaskChange(task, previous, input.managerId, changedProposal);
        const next = this.nextTask(task, previous, changedProposal);
        const record = this.nextTaskRecord(next, previous, changedProposal, input);
        this.write("task", task.id, record);
        return next;
      },
    );
  }

  /** Stable feature action identity/CAS. No wire caller can use this as an authority grant. */
  mutateTask(
    input: ManagerMutation,
    operation: unknown,
    apply: () => StoredManagerTask,
  ): ManagerTask {
    return this.request(input, operation, ManagerTaskSchema, () => {
      const record = parse(TaskRecordSchema, apply());
      if (record.principalKey !== input.principalKey || record.task.managerId !== input.managerId)
        throw new ManagerError("MANAGER_ACCESS_DENIED");
      this.write("task", record.task.id, record);
      if (record.executionPlan)
        this.write(
          "execution-plan",
          managerDigest([
            record.task.id,
            record.executionPlan.proposalRevision,
            record.executionPlan.proposalDigest,
            record.executionPlan.generation,
          ]),
          {
            version: 1,
            taskId: record.task.id,
            principalKey: record.principalKey,
            plan: record.executionPlan,
          },
        );
      return record.task;
    });
  }

  getExecutionPlan(
    input: { taskId: string; proposalRevision: number; proposalDigest: string; generation: number },
    principalKey: string,
  ) {
    if (input.generation === 0) return undefined;
    const schema = z
      .object({
        version: z.literal(1),
        taskId: Id,
        principalKey: Id,
        plan: ManagerExecutionPlanSchema,
      })
      .strict();
    const row = this.read(
      "execution-plan",
      managerDigest([input.taskId, input.proposalRevision, input.proposalDigest, input.generation]),
      schema,
    );
    if (!row) {
      const current = this.getTask(input.taskId, principalKey)?.executionPlan;
      if (
        current?.generation === input.generation &&
        current.proposalRevision === input.proposalRevision &&
        current.proposalDigest === input.proposalDigest
      )
        return current;
      throw new ManagerError("MANAGER_RESULT_STALE");
    }
    const value = row;
    if (value.taskId !== input.taskId || value.principalKey !== principalKey)
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    if (
      value.plan.generation !== input.generation ||
      value.plan.proposalRevision !== input.proposalRevision ||
      value.plan.proposalDigest !== input.proposalDigest
    )
      throw new ManagerError("MANAGER_STORAGE_FAILED");
    return value.plan;
  }

  private nextTask(
    task: ManagerTask,
    previous: StoredManagerTask | null,
    changedProposal: boolean,
  ): ManagerTask {
    const next: ManagerTask = {
      ...task,
      revision: (previous?.task.revision ?? -1) + 1,
      createdAt: previous?.task.createdAt ?? task.createdAt,
      updatedAt: this.now(),
    };
    if (previous?.task.approved && !changedProposal) next.approved = previous.task.approved;
    if (changedProposal) {
      delete next.approved;
      delete next.review;
      delete next.queue;
      next.state = "awaiting_approval";
    }
    if (previous && previous.task.resultRevision !== next.resultRevision) delete next.review;
    return ManagerTaskSchema.parse(next);
  }

  private nextTaskRecord(
    task: ManagerTask,
    previous: StoredManagerTask | null,
    changedProposal: boolean,
    input: ManagerMutation & { authorityKey?: string },
  ): StoredManagerTask {
    if (
      previous?.authorityKey &&
      input.authorityKey &&
      previous.authorityKey !== input.authorityKey &&
      !changedProposal
    )
      throw new ManagerError("MANAGER_ACCESS_DENIED");
    let approvedEnvelope = previous?.approvedEnvelope;
    let authorityKey = previous?.authorityKey ?? input.authorityKey;
    if (!approvedEnvelope && task.approved) approvedEnvelope = task.proposal;
    if (changedProposal) {
      approvedEnvelope = undefined;
      authorityKey = undefined;
    }
    const retained = changedProposal ? undefined : previous;
    return parse(TaskRecordSchema, {
      version: 1,
      principalKey: input.principalKey,
      task,
      approvedEnvelope,
      authorityKey,
      durablePrincipal: retained?.durablePrincipal,
      delegation: previous?.delegation,
      projectReservationId: retained?.projectReservationId,
      executionPlan: retained?.executionPlan,
      repairContentDigest: retained?.repairContentDigest,
    });
  }

  rollover(
    input: ManagerMutation & {
      teamId: string;
      specialistId: string;
      expectedRevision: number;
      placement: ManagerPlacement;
      conversation?: ConversationBinding;
    },
  ): ManagerTeam {
    const team = this.getTeam(input.teamId, input.principalKey);
    if (!team) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const placement = fixedPlacement(ManagerPlacementSchema.parse(input.placement));
    const member = team.members.find((item) => item.id === input.specialistId);
    if (!member || !placement.predecessorAgentId) throw new ManagerError("MANAGER_SCOPE_INVALID");
    const sameLocation = member.placements.filter(
      (item) =>
        item.hostId === placement.hostId &&
        item.projectId === placement.projectId &&
        item.workspaceId === placement.workspaceId,
    );
    const existing = member.placements.find((item) => item.agentId === placement.agentId);
    if (!existing && sameLocation.at(-1)?.agentId !== placement.predecessorAgentId)
      throw new ManagerError("MANAGER_SCOPE_INVALID");
    const members = team.members.map((item) =>
      item.id === member.id
        ? { ...item, placements: existing ? item.placements : [...item.placements, placement] }
        : item,
    );
    return this.saveTeam({
      ...input,
      team: { id: team.id, name: team.name, purpose: team.purpose, scope: team.scope, members },
      conversations: input.conversation ? { [placement.agentId]: input.conversation } : {},
    });
  }

  page(
    managerId: string,
    principalKey: string,
    cursor?: string,
    size = 100,
  ): { teams: ManagerTeam[]; tasks: ManagerTask[]; nextCursor: string | null } {
    this.requireManager(managerId, principalKey);
    if (!Number.isSafeInteger(size) || size < 1 || size > 100)
      throw new ManagerError("MANAGER_INVALID_REQUEST");
    const entries: Array<{ key: string; team?: ManagerTeam; task?: ManagerTask }> = [];
    for (const row of this.database
      .prepare("SELECT kind,id,body FROM manager_records WHERE kind IN ('team','task')")
      .all()) {
      try {
        const key = managerDigest([row.kind, row.id]);
        if (row.kind === "team") {
          const record = parse(TeamRecordSchema, JSON.parse(String(row.body)));
          if (record.team.id !== row.id) throw new Error();
          if (record.principalKey === principalKey && record.managerIds.includes(managerId))
            entries.push({ key, team: record.team });
        } else {
          const record = parse(TaskRecordSchema, JSON.parse(String(row.body)));
          if (record.task.id !== row.id) throw new Error();
          if (record.principalKey === principalKey && record.task.managerId === managerId)
            entries.push({ key, task: record.task });
        }
      } catch {
        throw new ManagerError("MANAGER_STORAGE_FAILED");
      }
    }
    entries.sort((left, right) => left.key.localeCompare(right.key));
    const start = cursor ? entries.findIndex((entry) => entry.key === cursor) + 1 : 0;
    if (cursor && start === 0) throw new ManagerError("MANAGER_INVALID_REQUEST");
    const selected = entries.slice(start, start + size);
    return {
      teams: selected.flatMap((entry) => (entry.team ? [entry.team] : [])),
      tasks: selected.flatMap((entry) => (entry.task ? [entry.task] : [])),
      nextCursor: start + size < entries.length ? selected.at(-1)!.key : null,
    };
  }
}
