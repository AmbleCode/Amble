import { RESPONSIBILITY_ID_PREFIX } from "@getpaseo/protocol/bots-compat-aliases";
import { randomUUID } from "node:crypto";
import type { BotsConnectionRuleCheckResult } from "../connections/index.js";
import { hash, canonical } from "./digest.js";
import { publicRecord, assertStoredIdentity } from "./records.js";
import { validateCoverageReport, applyReport, reserveOutboxSlot } from "./reports.js";
import {
  compareSourceRuleObservation,
  reviewedSourceRuleState,
  sourceRuleSlots,
  sourceRuleNextCheck,
} from "./source-rules.js";
import { controlSummary, isPrivateAccessDenial, cleanupAction } from "./controls.js";
import {
  BotResponsibilitiesRequestSchema,
  BotResponsibilityReportSchema,
  BotResponsibilityRequestIdSchema,
  canonicalBotResponsibilityRequest,
  type BotResponsibilitiesRequest,
  type BotResponsibilitiesResult,
  type BotResponsibility,
  type BotResponsibilityControl,
  type BotResponsibilityControlReceipt,
} from "@getpaseo/protocol/bot-responsibilities";
import {
  BotsResponsibilityError as Fault,
  BotsResponsibilityAuthoritySchema,
  BotsResponsibilityStateSchema,
  BotsResponsibilityFencesSchema,
  type BotsResponsibilityState,
  type StoredResponsibility,
  type BotsResponsibilityAccess,
  type BotsResponsibilityPorts,
  type BotsResponsibilityWakeContext,
  type BotsResponsibilityWakeLease,
  type BotsResponsibilityReportRequest,
  type BotsSourceRuleCheckResult,
  type BotsSourceRuleCheckpoint,
} from "./contracts.js";
import { ambleKnownOutside, asOutsideWork } from "../../../safety/amble-permissions/index.js";

function returnedRecords(
  result: BotResponsibilitiesResult | BotsSourceRuleCheckResult,
): BotResponsibility[] {
  if (result.type === "snapshot") return result.records;
  return "record" in result && result.record ? [result.record] : [];
}
type ReadRequest = Extract<
  BotResponsibilitiesRequest,
  { action: "snapshot" | "recover" | "control_snapshot" }
>;
type MutationRequest = Exclude<BotResponsibilitiesRequest, ReadRequest>;
const empty = (): BotsResponsibilityState => ({
  version: 1,
  requestHighWater: 0,
  records: [],
  receipts: [],
  outbox: [],
});
const actor = (access: Pick<BotsResponsibilityAccess, "actor" | "agentId">) =>
  access.actor === "owner" ? "owner" : `agent:${access.agentId}`;

/** One bounded intent/outbox owner. The canonical scheduler owns every delayed execution. */
export class BotsResponsibilitiesService {
  private disposed = false;
  private readonly states = new Map<string, BotsResponsibilityState>();
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly deliveryTails = new Map<string, Promise<unknown>>();
  private readonly inhibited = new Set<string>();
  private readonly active = new Map<
    string,
    {
      context: BotsResponsibilityWakeContext;
      token: object;
      observedRun: boolean;
    }
  >();
  // Permanent per-process recognition, bounded by 128 responsibility records. A revoked wake
  // must fail closed instead of silently returning the ordinary-turn MCP grant.
  private readonly recognized = new Map<string, { agentId: string; runId: string }>();
  private readonly tokens = new Map<string, object>();
  private readonly poisoned = new Set<string>();
  private readonly reportOutputs = new WeakMap<object, () => void>();
  constructor(private readonly ports: BotsResponsibilityPorts) {}
  private now() {
    return this.ports.now?.() ?? Date.now();
  }
  private key(ownerId: string, id: string) {
    return `${ownerId}/${id}`;
  }
  private serial<T>(ownerId: string, work: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(ownerId) ?? Promise.resolve()).then(work);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(ownerId, tail);
    void tail.then(() => {
      if (this.tails.get(ownerId) === tail) this.tails.delete(ownerId);
      return undefined;
    });
    return result;
  }
  private async authorize(access: BotsResponsibilityAccess | null, ownerOnly = false) {
    if (this.disposed) throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
    if (!access || (ownerOnly && access.actor !== "owner") || !(await access.authorize()))
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    access.assertCurrent();
    if (this.poisoned.has(access.ownerId)) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    return access;
  }
  private privateDenied(error: unknown) {
    return isPrivateAccessDenial(error, this.ports.isPrivateAccessDenial);
  }
  private async load(ownerId: string) {
    const cached = this.states.get(ownerId);
    if (cached) return cached;
    let state: BotsResponsibilityState;
    try {
      state = BotsResponsibilityStateSchema.parse(
        (await this.ports.persistence.load(ownerId)) ?? empty(),
      );
      const fences = BotsResponsibilityFencesSchema.parse(
        (await this.ports.persistence.loadFences(ownerId)) ?? {},
      );
      const seen = new Set<string>();
      const originalHighWater = state.requestHighWater;
      for (const record of state.records) {
        if (seen.has(record.id)) throw new Error("duplicate record");
        seen.add(record.id);
        this.restoreRecord(state, record, fences[record.id], ownerId, originalHighWater);
      }
      if (
        new Set(state.receipts.map((r) => r.requestId)).size !== state.receipts.length ||
        state.receipts.some(
          (r) => Number(r.requestId) > state.requestHighWater || !seen.has(r.recordId),
        ) ||
        new Set(state.outbox.map((r) => r.id)).size !== state.outbox.length ||
        state.outbox.some((r) => !seen.has(r.recordId))
      )
        throw new Error("invalid receipt");
    } catch {
      throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
    }
    this.states.set(ownerId, state);
    return state;
  }
  private restoreRecord(
    state: BotsResponsibilityState,
    record: StoredResponsibility,
    fence: import("./contracts.js").BotsResponsibilityFences[string] | undefined,
    ownerId: string,
    originalHighWater: number,
  ) {
    assertStoredIdentity(record, ownerId);
    if (fence && fence.revision >= record.revision)
      this.restoreFence(state, record, fence, originalHighWater);
    if (record.activeWake?.phase === "admitted") {
      record.activeWake.phase = "unknown";
      if (record.desiredState === "active") record.status = "recovery_required";
      record.nextWakeAt = null;
    }
    if (record.activeWake?.runId)
      this.recognized.set(this.key(ownerId, record.id), {
        agentId: record.target.agentId,
        runId: record.activeWake.runId,
      });
    if (
      record.desiredState === "active" &&
      record.activeWake?.phase === "unknown" &&
      record.activeWake.runId
    )
      this.recoveryUpdate(state, record, record.activeWake.runId);
  }
  private restoreFence(
    state: BotsResponsibilityState,
    record: StoredResponsibility,
    fence: import("./contracts.js").BotsResponsibilityFences[string],
    originalHighWater: number,
  ) {
    record.revision = fence.revision;
    record.desiredState = fence.desiredState;
    record.status = fence.desiredState === "paused" ? "paused" : "complete";
    record.nextWakeAt = null;
    const action = fence.desiredState === "paused" ? "pause" : "complete";
    if (Number(fence.requestId) > originalHighWater) {
      record.supersededScheduleId = record.scheduleId;
      record.supersededRunId = record.activeWake?.runId ?? null;
      record.cleanup = record.supersededRunId ? "stopping" : "none";
      this.addReceipt(state, fence.requestId, fence.digest, record, { actor: "owner" }, action);
    }
    const receipt = state.receipts.find((row) => row.requestId === fence.requestId);
    if (receipt && receipt.digest === fence.digest && receipt.recordId === record.id)
      receipt.controlAction = action;
  }
  private async save(ownerId: string, state: BotsResponsibilityState, check: () => void) {
    const next = BotsResponsibilityStateSchema.parse(state);
    check();
    try {
      await this.ports.persistence.save(ownerId, next, check);
    } catch (error) {
      // The private persistence owner emits these only before its atomic write.
      // A definite capacity/admission rejection must not poison unrelated work.
      if (
        error instanceof Fault &&
        [
          "BOT_RESPONSIBILITY_LIMIT",
          "BOT_RESPONSIBILITY_INVALID",
          "BOT_RESPONSIBILITY_DENIED",
          "BOT_RESPONSIBILITY_STALE",
          "BOT_RESPONSIBILITY_CONFLICT",
        ].includes(error.code)
      )
        throw error;
      this.poisoned.add(ownerId);
      throw error instanceof Fault ? error : new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    }
    // A report may itself retire its wake. Validate the captured pre-write
    // authority before publishing that transition, without another await.
    // Even a late denial must leave cache and committed storage in agreement.
    try {
      check();
    } finally {
      this.states.set(ownerId, next);
    }
    return next;
  }
  private record(state: BotsResponsibilityState, id: string) {
    const record = state.records.find((r) => r.id === id);
    if (!record) throw new Fault("BOT_RESPONSIBILITY_STALE");
    return record;
  }
  private cached(ownerId: string) {
    const state = this.states.get(ownerId);
    if (!state) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    return state;
  }
  private deliveryFence(
    access: BotsResponsibilityAccess,
    checks: Array<() => void>,
    signal?: AbortSignal,
  ) {
    const check = () => {
      if (this.disposed) throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
      if (signal?.aborted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      access.assertCurrent();
      if (this.poisoned.has(access.ownerId)) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
      for (const checkRecord of checks) checkRecord();
      access.assertCurrent();
    };
    check();
    return check;
  }
  private token(ownerId: string, id: string) {
    const key = this.key(ownerId, id);
    let token = this.tokens.get(key);
    if (!token) {
      token = {};
      this.tokens.set(key, token);
    }
    return token;
  }
  private invalidate(ownerId: string, id: string) {
    this.inhibited.add(this.key(ownerId, id));
    this.tokens.set(this.key(ownerId, id), {});
    this.active.delete(this.key(ownerId, id));
  }
  /** Invoke synchronously when existing principal, page, source or Bot authority revokes. */
  invalidateAgent(agentId: string) {
    for (const [ownerId, state] of this.states)
      for (const record of state.records)
        if (record.target.agentId === agentId) this.invalidate(ownerId, record.id);
  }
  dispose() {
    this.disposed = true;
    for (const [ownerId, state] of this.states)
      for (const record of state.records) this.invalidate(ownerId, record.id);
  }
  private async authority(
    access: BotsResponsibilityAccess,
    record: StoredResponsibility,
    sources = true,
  ) {
    await this.authorize(access);
    const resolved = await this.ports.resolveAuthority(access, record.target);
    const original = canonical(record.authority);
    const current = BotsResponsibilityAuthoritySchema.parse(resolved.snapshot);
    if (original !== canonical(current)) throw new Fault("BOT_RESPONSIBILITY_STALE");
    const baseCheck = () => {
      access.assertCurrent();
      resolved.assertCurrent();
      if (this.poisoned.has(access.ownerId)) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    };
    baseCheck();
    const sourceCheck = sources
      ? await this.ports.assertSources(access, publicRecord(record), baseCheck)
      : undefined;
    const check = () => {
      baseCheck();
      if (typeof sourceCheck === "function") sourceCheck();
    };
    check();
    return { ...resolved, baseCheck, check };
  }
  private checkBudget(record: StoredResponsibility, at: string) {
    const when = Date.parse(at),
      expires = Date.parse(record.budget.expiresAt);
    if (
      !Number.isFinite(when) ||
      when > expires ||
      expires <= this.now() ||
      record.wakesUsed >= record.budget.maxWakes ||
      record.sourceCeiling.some((source) => source.expiresAt < when)
    )
      throw new Fault("BOT_RESPONSIBILITY_LIMIT");
  }
  private prepareWake(record: StoredResponsibility, at: string) {
    this.checkBudget(record, at);
    record.pendingNextWakeAt = null;
    record.reportedWakeId = null;
    const id = this.ports.newId?.() ?? randomUUID();
    record.nextWakeAt = at;
    record.scheduleId = `${RESPONSIBILITY_ID_PREFIX}${id}`;
    record.activeWake = {
      id,
      revision: record.revision,
      scheduleId: record.scheduleId,
      runId: null,
      phase: "prepared",
    };
    record.status = "waiting";
  }
  private async reserve(
    access: BotsResponsibilityAccess,
    record: StoredResponsibility,
    check: () => void,
  ) {
    const wake = record.activeWake;
    if (!wake || wake.phase !== "prepared" || !record.nextWakeAt) return;
    const frozen = {
      id: wake.scheduleId,
      agentId: record.target.agentId,
      at: record.nextWakeAt,
      ...(record.runOn ? { runOn: record.runOn } : {}),
      prompt: record.sourceRule
        ? `Check Bots source rule ${record.id}, revision ${record.revision}, wake ${wake.id} with check_bot_responsibility_sources first. Initial and unchanged snapshots are checkpointed quietly by the host. React only to its changed decision under the saved objective, then report the actual outcome once. Never create another source effect, cadence or responsibility. Objective: ${record.objective}`
        : `Continue Bots responsibility ${record.id}, revision ${record.revision}, wake ${wake.id}. Read its current host checkpoint and use the responsibility report tool. Objective: ${record.objective}`,
    };
    const reserve = () =>
      this.ports.schedule.reserve({ ...frozen, requestDigest: hash(canonical(frozen)) }, check);
    // A wake written under somebody else's words stays theirs after the owner writes to the chat.
    if (await ambleKnownOutside(record.target.agentId)) await asOutsideWork(reserve);
    else await reserve();
    check();
    const current = await this.ports.schedule.inspect(wake.scheduleId);
    check();
    if (
      !current ||
      current.id !== wake.scheduleId ||
      current.agentId !== record.target.agentId ||
      Date.parse(current.at) !== Date.parse(record.nextWakeAt)
    )
      throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    // A crash that admitted this reservation is never permission to create/replay another.
    if (current.runs.length) {
      wake.phase = "unknown";
      record.status = "recovery_required";
      record.nextWakeAt = null;
    } else wake.phase = "scheduled";
    await this.authorize(access);
    check();
  }
  private nextRequestId(state: BotsResponsibilityState) {
    return String(state.requestHighWater + 1);
  }
  private result(
    state: BotsResponsibilityState,
    record: StoredResponsibility,
  ): BotResponsibilitiesResult {
    return {
      type: "responsibility",
      record: publicRecord(record),
      nextRequestId: this.nextRequestId(state),
    };
  }
  private receipt(
    state: BotsResponsibilityState,
    requestId: string,
    digest: string,
    access: BotsResponsibilityAccess,
  ) {
    const receipt = state.receipts.find((r) => r.requestId === requestId);
    if (receipt && (receipt.digest !== digest || receipt.actor !== actor(access)))
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    if (!receipt && Number(requestId) <= state.requestHighWater)
      throw new Fault("BOT_RESPONSIBILITY_RETIRED");
    return receipt;
  }
  private addReceipt(
    state: BotsResponsibilityState,
    requestId: string,
    digest: string,
    record: StoredResponsibility,
    access: Pick<BotsResponsibilityAccess, "actor" | "agentId">,
    controlAction?: "pause" | "complete",
  ) {
    state.requestHighWater = Math.max(state.requestHighWater, Number(requestId));
    if (state.receipts.length === 256) {
      const index = state.receipts.findIndex((r) => r.status === "committed");
      if (index < 0) throw new Fault("BOT_RESPONSIBILITY_LIMIT");
      state.receipts.splice(index, 1);
    }
    const receipt: BotsResponsibilityState["receipts"][number] = {
      requestId,
      digest,
      recordId: record.id,
      actor: actor(access),
      target: record.target,
      status: "prepared",
      ...(controlAction ? { controlAction } : {}),
    };
    state.receipts.push(receipt);
    return receipt;
  }
  /** Bot reset: the unfinished goals kept for these conversations. Owner only. */
  async openForAgents(access: BotsResponsibilityAccess | null, agentIds: ReadonlySet<string>) {
    const current = await this.authorize(access, true);
    const state = await this.serial(current.ownerId, () => this.load(current.ownerId));
    return structuredClone(
      state.records.filter(
        (record) => agentIds.has(record.target.agentId) && record.desiredState !== "complete",
      ),
    );
  }
  /** Bot reset: finishes those goals through the ordinary owner action. The records stay. */
  async completeForAgents(
    access: BotsResponsibilityAccess | null,
    agentIds: ReadonlySet<string>,
  ): Promise<number> {
    const open = await this.openForAgents(access, agentIds);
    for (const record of open) {
      const state = await this.load(access!.ownerId);
      await this.execute(access, {
        action: "complete",
        requestId: this.nextRequestId(state),
        id: record.id,
        expectedRevision: record.revision,
      });
    }
    return open.length;
  }
  async execute(
    access: BotsResponsibilityAccess | null,
    raw: unknown,
  ): Promise<BotResponsibilitiesResult> {
    const current = await this.authorize(access, true); // private reads gate before parsing/loading
    const parsed = BotResponsibilitiesRequestSchema.safeParse(raw);
    if (!parsed.success) throw new Fault("BOT_RESPONSIBILITY_INVALID");
    const request = parsed.data;
    if ("target" in request && request.target.serverId !== this.ports.serverId)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    // Publish inhibition before any serialized persistence/native cleanup wait.
    if (request.action === "pause" || request.action === "complete") {
      const cached = this.states.get(current.ownerId)?.records.find((r) => r.id === request.id);
      if (cached && cached.revision === request.expectedRevision)
        this.invalidate(current.ownerId, request.id);
    }
    try {
      const result = await this.serial(current.ownerId, () => this.executeSerial(current, request));
      return await this.finishOwnerResult(current, request, result);
    } catch (error) {
      if (
        (request.action === "snapshot" || request.action === "recover") &&
        this.privateDenied(error)
      ) {
        await this.authorize(current, true);
        throw new Fault("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
      }
      throw error instanceof Fault ? error : new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    }
  }
  private async finishOwnerResult(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    result: BotResponsibilitiesResult,
  ): Promise<BotResponsibilitiesResult> {
    try {
      await this.assertDelivery(access, request, result);
      return result;
    } catch (error) {
      if (!this.privateDenied(error)) throw error;
      await this.authorize(access, true);
      if (!cleanupAction(request) && request.action !== "recover") throw error;
      const receipt = await this.controlReceipt(access, request);
      if (!receipt) throw error;
      await this.assertDelivery(access, request, receipt);
      return receipt;
    }
  }
  private async controlReceipt(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
  ): Promise<BotResponsibilityControlReceipt | null> {
    return this.controlReceiptFromState(access, request, await this.load(access.ownerId));
  }
  private controlReceiptFromState(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    state: BotsResponsibilityState,
  ): BotResponsibilityControlReceipt | null {
    if (request.action !== "recover" && request.action !== "pause" && request.action !== "complete")
      return null;
    const digest =
      request.action === "recover"
        ? request.expectedDigest
        : hash(canonicalBotResponsibilityRequest(request));
    const receipt = this.receipt(state, request.requestId, digest, access);
    if (!receipt?.controlAction) return null;
    if (request.action !== "recover" && receipt.controlAction !== request.action)
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    const record = this.record(state, receipt.recordId);
    if (request.action === "recover" && canonical(request.target) !== canonical(receipt.target))
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    access.assertCurrent();
    return {
      type: "control_receipt",
      requestId: receipt.requestId,
      digest: receipt.digest,
      status: receipt.status,
      control: controlSummary(record, true),
      nextRequestId: this.nextRequestId(state),
    };
  }
  private async controls(
    access: BotsResponsibilityAccess,
    state: BotsResponsibilityState,
    request: Extract<ReadRequest, { action: "control_snapshot" }>,
  ): Promise<BotResponsibilitiesResult> {
    const controls: BotResponsibilityControl[] = [];
    for (const record of state.records.filter(
      (r) => canonical(r.target) === canonical(request.target),
    )) {
      let restricted = false;
      try {
        await this.authority(access, record);
      } catch (error) {
        if (!this.privateDenied(error)) throw error;
        restricted = true;
      }
      await this.authorize(access, true);
      controls.push(controlSummary(record, restricted));
    }
    return {
      type: "controls",
      controls,
      nextRequestId: this.nextRequestId(state),
    };
  }
  private async readRequest(
    access: BotsResponsibilityAccess,
    state: BotsResponsibilityState,
    request: ReadRequest,
  ): Promise<BotResponsibilitiesResult> {
    if (request.action === "control_snapshot") return this.controls(access, state, request);
    if (request.action === "snapshot") {
      const target = await this.ports.resolveAuthority(access, request.target);
      target.assertCurrent();
      access.assertCurrent();
      return {
        type: "snapshot",
        records: state.records
          .filter(
            (r) =>
              canonical(r.target) === canonical(request.target) &&
              (!request.recordId || r.id === request.recordId),
          )
          .map(publicRecord),
        nextRequestId: this.nextRequestId(state),
      };
    }
    const receipt = state.receipts.find((r) => r.requestId === request.requestId);
    if (
      receipt &&
      (receipt.digest !== request.expectedDigest ||
        receipt.actor !== "owner" ||
        canonical(receipt.target) !== canonical(request.target))
    )
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    return {
      type: "recovery",
      status:
        receipt?.status ??
        (Number(request.requestId) <= state.requestHighWater ? "retired" : "not_found"),
      record: receipt ? publicRecord(this.record(state, receipt.recordId)) : null,
      nextRequestId: this.nextRequestId(state),
    };
  }
  private async createRecord(
    access: BotsResponsibilityAccess,
    state: BotsResponsibilityState,
    request: Extract<BotResponsibilitiesRequest, { action: "create" }>,
  ) {
    if (state.records.length >= 128) throw new Fault("BOT_RESPONSIBILITY_LIMIT");
    if (request.sourceRule && access.sourceRulesSupported !== true)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const resolved = await this.ports.resolveAuthority(access, request.target);
    const authority = BotsResponsibilityAuthoritySchema.parse(resolved.snapshot);
    if (
      authority.ownerId !== access.ownerId ||
      canonical(authority.target) !== canonical(request.target)
    )
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (
      authority.provider !== request.expectedProvider ||
      authority.model !== request.expectedModel
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    access.assertCurrent();
    resolved.assertCurrent();
    const record: StoredResponsibility = {
      id: this.ports.newId?.() ?? randomUUID(),
      target: request.target,
      provider: authority.provider,
      model: authority.model,
      ...(request.runOn ? { runOn: request.runOn } : {}),
      authority,
      name: request.name,
      objective: request.objective,
      updateCriteria: request.updateCriteria,
      sourceCeiling: request.sourceCeiling,
      ...(request.sourceRule ? { sourceRule: request.sourceRule } : {}),
      revision: 1,
      status: "waiting",
      desiredState: "active",
      pendingNextWakeAt: null,
      reportedWakeId: null,
      supersededScheduleId: null,
      supersededRunId: null,
      nextWakeAt: null,
      scheduleId: null,
      activeWake: null,
      progress: "",
      lastSuccessfulCoverage: null,
      lastReport: null,
      lastMeaningfulDigest: null,
      budget: request.budget,
      wakesUsed: 0,
      cleanup: "none",
      updatedAt: new Date(this.now()).toISOString(),
    };
    if (record.sourceRule && !this.ports.sourceRules)
      throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
    record.sourceRuleState = reviewedSourceRuleState(record);
    this.prepareWake(record, request.nextWakeAt);
    state.records.push(record);
    return record;
  }
  private async prepareRecord(
    access: BotsResponsibilityAccess,
    state: BotsResponsibilityState,
    request: MutationRequest,
  ) {
    if (request.action === "create") return this.createRecord(access, state, request);
    const record = this.record(state, request.id);
    if (
      request.action === "edit" &&
      (record.sourceRule || request.sourceRule) &&
      access.sourceRulesSupported !== true
    )
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (
      request.action === "edit" &&
      (record.provider !== request.expectedProvider || record.model !== request.expectedModel)
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    if (record.revision !== request.expectedRevision || record.desiredState === "complete")
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    this.assertMutationOutcomeKnown(record, request);
    if (
      request.action === "schedule_wake" &&
      (record.sourceRule ||
        record.desiredState !== "active" ||
        record.activeWake?.phase === "admitted")
    )
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    return record;
  }
  private assertMutationOutcomeKnown(record: StoredResponsibility, request: MutationRequest) {
    if (
      (request.action === "edit" || request.action === "resume") &&
      record.sourceRuleState?.activeCheck &&
      !record.sourceRuleState.checkpoint?.acknowledged
    )
      throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
    if (
      request.action === "resume" &&
      (record.status === "recovery_required" || record.activeWake?.phase === "unknown")
    )
      throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
  }
  private async stageMutation(
    access: BotsResponsibilityAccess,
    record: StoredResponsibility,
    request: MutationRequest,
    digest: string,
    check: () => void,
  ) {
    if (request.action === "create") return;
    let sourceCheck: void | (() => void) = undefined;
    const previous = structuredClone(record);
    this.invalidate(access.ownerId, record.id);
    record.supersededScheduleId = previous.scheduleId;
    record.supersededRunId = previous.activeWake?.runId ?? null;
    record.revision++;
    if (request.action === "pause" || request.action === "complete") {
      await this.ports.persistence.fence(access.ownerId, record.id, {
        revision: record.revision,
        requestId: request.requestId,
        digest,
        desiredState: request.action === "pause" ? "paused" : "complete",
      });
      check();
      record.desiredState = request.action === "pause" ? "paused" : "complete";
      record.status = request.action === "pause" ? "paused" : "complete";
      record.nextWakeAt = null;
      record.cleanup = previous.activeWake?.runId ? "stopping" : "none";
    } else {
      if (previous.activeWake?.phase === "unknown") throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
      if (request.action === "edit") {
        if (request.runOn !== undefined) record.runOn = request.runOn;
        record.name = request.name;
        record.objective = request.objective;
        record.updateCriteria = request.updateCriteria;
        record.sourceCeiling = request.sourceCeiling;
        record.sourceRule = request.sourceRule;
        record.budget = request.budget;
        if (record.sourceRule && !this.ports.sourceRules)
          throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
        record.sourceRuleState = reviewedSourceRuleState(record);
        sourceCheck = await this.ports.assertSources(access, publicRecord(record), check);
        check();
        if (typeof sourceCheck === "function") sourceCheck();
      }
      const nextAt = request.nextWakeAt ?? previous.nextWakeAt;
      if (!nextAt) throw new Fault("BOT_RESPONSIBILITY_INVALID");
      record.desiredState = "active";
      this.prepareWake(record, nextAt);
    }
    return sourceCheck;
  }
  private async executeSerial(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    self = false,
  ): Promise<BotResponsibilitiesResult> {
    let state = structuredClone(await this.load(access.ownerId));
    await this.authorize(access, !self);
    if (
      request.action === "snapshot" ||
      request.action === "recover" ||
      request.action === "control_snapshot"
    )
      return this.readRequest(access, state, request);
    const digest = hash(canonicalBotResponsibilityRequest(request));
    let receipt = this.receipt(state, request.requestId, digest, access);
    if (receipt?.status === "committed")
      return this.result(state, this.record(state, receipt.recordId));
    let record = receipt
      ? this.record(state, receipt.recordId)
      : await this.prepareRecord(access, state, request);
    // Current full-owner cleanup carries no native, source or provider effect.
    // Replaced execution authority must remain stoppable without promoting it.
    const cleanup = request.action === "pause" || request.action === "complete";
    const authority = cleanup
      ? { check: () => access.assertCurrent() }
      : await this.authority(access, record, request.action !== "edit" || !!receipt);
    let check = authority.check;
    if (!receipt) {
      const sourceCheck = await this.stageMutation(access, record, request, digest, check);
      if (typeof sourceCheck === "function") {
        const baseCheck = check;
        check = () => {
          baseCheck();
          sourceCheck();
        };
      }
      record.updatedAt = new Date(this.now()).toISOString();
      receipt = this.addReceipt(
        state,
        request.requestId,
        digest,
        record,
        access,
        cleanupAction(request),
      );
      state = await this.save(access.ownerId, state, check);
      record = this.record(state, record.id);
      receipt = state.receipts.find((r) => r.requestId === request.requestId)!;
    }
    // The old exact schedule is disabled before the replacement becomes eligible.
    if (record.supersededScheduleId) {
      await this.ports.schedule.pause(record.supersededScheduleId);
      check();
      if (record.supersededRunId && this.ports.schedule.stopRun) {
        record.cleanup = await this.ports.schedule.stopRun(
          record.supersededScheduleId,
          record.supersededRunId,
        );
        check();
      }
    }
    await this.reserve(access, record, check);
    check();
    receipt.status = "committed";
    record.supersededScheduleId = null;
    record.supersededRunId = null;
    state = await this.save(access.ownerId, state, check);
    if (record.desiredState === "active" && record.status !== "recovery_required")
      this.inhibited.delete(this.key(access.ownerId, record.id));
    return this.result(state, this.record(state, record.id));
  }
  /** Adapter invokes the returned fence at its final synchronous disclosure boundary. */
  async assertDelivery(
    access: BotsResponsibilityAccess | null,
    request: BotResponsibilitiesRequest,
    result: BotResponsibilitiesResult,
    signal?: AbortSignal,
  ): Promise<() => void> {
    if (signal?.aborted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const current = await this.authorize(access, true);
    if ("target" in request && request.target.serverId !== this.ports.serverId)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (result.type === "controls" || result.type === "control_receipt") {
      const check = await this.assertControlDelivery(current, request, result);
      return this.deliveryFence(current, [check], signal);
    }
    const records = returnedRecords(result);
    const checks: Array<() => void> = [];
    for (const record of records)
      checks.push(await this.assertPrivateRecord(current, request, record));
    return this.deliveryFence(current, checks, signal);
  }
  private async assertPrivateRecord(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    record: BotResponsibility,
  ) {
    const stored = this.record(await this.load(access.ownerId), record.id);
    let authorityCheck: () => void;
    try {
      authorityCheck = (await this.authority(access, stored)).check;
    } catch (error) {
      if (!this.privateDenied(error)) throw error;
      await this.authorize(access, true);
      throw new Fault("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
    }
    const check = () => {
      access.assertCurrent();
      const latest = this.record(this.cached(access.ownerId), record.id);
      if (
        record.revision !== latest.revision ||
        canonical(record.target) !== canonical(latest.target) ||
        record.target.serverId !== this.ports.serverId ||
        ("target" in request && canonical(record.target) !== canonical(request.target)) ||
        ("id" in request && record.id !== request.id)
      )
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      try {
        authorityCheck();
      } catch (error) {
        if (!this.privateDenied(error)) throw error;
        access.assertCurrent();
        throw new Fault("BOT_RESPONSIBILITY_PRIVATE_UNAVAILABLE");
      }
      access.assertCurrent();
    };
    check();
    return check;
  }
  private async assertControlDelivery(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    result: Extract<BotResponsibilitiesResult, { type: "controls" | "control_receipt" }>,
  ) {
    await this.load(access.ownerId);
    const check = () => this.assertCurrentControls(access, request, result);
    check();
    return check;
  }
  private assertCurrentControls(
    access: BotsResponsibilityAccess,
    request: BotResponsibilitiesRequest,
    result: Extract<BotResponsibilitiesResult, { type: "controls" | "control_receipt" }>,
  ) {
    const state = this.cached(access.ownerId);
    if (result.type === "control_receipt") {
      const expected = this.controlReceiptFromState(access, request, state);
      if (!expected || canonical(expected) !== canonical(result))
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      return;
    }
    if (request.action !== "control_snapshot" || request.target.serverId !== this.ports.serverId)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    for (const row of result.controls) {
      const stored = this.record(state, row.id);
      if (
        canonical(row.target) !== canonical(request.target) ||
        canonical(row) !== canonical(controlSummary(stored, row.code !== null))
      )
        throw new Fault("BOT_RESPONSIBILITY_STALE");
    }
    access.assertCurrent();
  }

  /** Called by the canonical scheduler before its due claim. Never spends wake budget. */
  async beforeClaim(ownerId: string, scheduleId: string): Promise<"run" | "defer"> {
    const access = await this.ports.ownerAccess(ownerId);
    // The scheduler may hold its exact store lock. Owner lifecycle work takes
    // this lane before pausing that schedule, so never queue behind it here.
    // serial() reserves synchronously; no await may split this check/reservation.
    if (!access || this.tails.has(ownerId)) return "defer";
    return this.serial(ownerId, async () => {
      const state = await this.load(ownerId);
      const record = state.records.find((r) => r.scheduleId === scheduleId);
      if (
        !record ||
        record.desiredState !== "active" ||
        record.status !== "waiting" ||
        record.activeWake?.phase !== "scheduled" ||
        this.inhibited.has(this.key(ownerId, record.id))
      )
        return "defer";
      try {
        const authority = await this.authority(access, record);
        this.checkBudget(record, record.nextWakeAt!);
        const ready = await this.ports.readiness(record.target.agentId);
        authority.check();
        return ready === "ready" ? "run" : "defer";
      } catch {
        return "defer";
      }
    });
  }
  /** Admission after the scheduler has durably claimed its exact run, before native loading. */
  async beginWake(
    ownerId: string,
    scheduleId: string,
    runId: string,
  ): Promise<BotsResponsibilityWakeLease> {
    const access = await this.ports.ownerAccess(ownerId);
    if (!access) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const admitted = await this.serial(ownerId, async () => {
      let state = structuredClone(await this.load(ownerId));
      const record = state.records.find((r) => r.scheduleId === scheduleId);
      if (
        !record ||
        record.desiredState !== "active" ||
        record.activeWake?.phase !== "scheduled" ||
        this.inhibited.has(this.key(ownerId, record.id))
      )
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      const authority = await this.authority(access, record);
      this.checkBudget(record, record.nextWakeAt!);
      const schedule = await this.ports.schedule.inspect(scheduleId);
      authority.check();
      if (
        !schedule ||
        schedule.agentId !== record.target.agentId ||
        schedule.runs.length !== 1 ||
        schedule.runs[0].id !== runId ||
        schedule.runs[0].status !== "running"
      )
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      if ((await this.ports.readiness(record.target.agentId)) !== "ready")
        throw new Fault("BOT_RESPONSIBILITY_DEFERRED");
      authority.check();
      const token = this.token(ownerId, record.id);
      const check = () => {
        // The wake outlives individual Connections metadata proofs. Every actual
        // source operation/report still obtains fresh exact source admission.
        authority.baseCheck();
        if (
          Date.parse(record.budget.expiresAt) <= this.now() ||
          record.sourceCeiling.some((source) => source.expiresAt <= this.now())
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
        if (
          this.inhibited.has(this.key(ownerId, record.id)) ||
          this.token(ownerId, record.id) !== token
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
      record.activeWake.runId = runId;
      record.activeWake.phase = "admitted";
      if (record.sourceRule) {
        const ruleState = record.sourceRuleState;
        if (!ruleState || (ruleState.activeCheck && !ruleState.checkpoint?.acknowledged))
          throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
        ruleState.activeCheck = {
          checkId: `source-check-${hash(canonical({ policy: ruleState.policyDigest, wake: record.activeWake.id, runId }))}`,
          startedAt: this.now(),
          deadlineAt: Math.min(
            this.now() + record.sourceRule.maxCheckMs,
            Date.parse(record.budget.expiresAt),
            ...record.sourceCeiling.map((source) => source.expiresAt),
          ),
        };
        ruleState.checkpoint = null;
      }
      record.wakesUsed++;
      record.status = "working";
      record.nextWakeAt = null;
      state = await this.save(ownerId, state, () => {
        authority.check();
        check();
      });
      return { record: this.record(state, record.id), authority, token, check };
    });
    const { record, authority, token, check } = admitted;
    const context: BotsResponsibilityWakeContext = {
      responsibilityId: record.id,
      revision: record.revision,
      wakeId: record.activeWake!.id,
      scheduleId,
      runId,
      target: record.target,
      expiresAt: Math.min(
        Date.parse(record.budget.expiresAt),
        ...record.sourceCeiling.map((s) => s.expiresAt),
      ),
      sources: record.sourceCeiling,
      ...(record.sourceRule && record.sourceRuleState?.activeCheck
        ? {
            rule: {
              policyDigest: record.sourceRuleState.policyDigest,
              checkId: record.sourceRuleState.activeCheck.checkId,
              runId,
              deadlineAt: record.sourceRuleState.activeCheck.deadlineAt,
              sourceSlots: sourceRuleSlots(record),
            },
          }
        : {}),
      authorize: async () => {
        try {
          await this.assertWakeCurrent(context);
          return true;
        } catch {
          return false;
        }
      },
      assertCurrent: () => this.assertContextCurrent(ownerId, context, check),
    };
    this.recognized.set(this.key(ownerId, record.id), {
      agentId: record.target.agentId,
      runId,
    });
    this.active.set(this.key(ownerId, record.id), {
      context,
      token,
      observedRun: false,
    });
    let sourceAdmissionCheck: (() => void) | undefined = authority.check;
    const assertCanRun = () => {
      context.assertCurrent();
      if (!sourceAdmissionCheck) throw new Fault("BOT_RESPONSIBILITY_STALE");
      sourceAdmissionCheck();
    };
    const assertAdmissionCurrent = async () => {
      sourceAdmissionCheck = undefined;
      await this.assertWakeCurrent(context, false);
      const current = await this.ports.ownerAccess(ownerId);
      if (!current) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      const refreshed = await this.authority(
        current,
        this.record(await this.load(ownerId), record.id),
      );
      context.assertCurrent();
      refreshed.check();
      sourceAdmissionCheck = refreshed.check;
    };
    return {
      initializationAdmission: {
        recheck: async (c) => {
          await assertAdmissionCurrent();
          await authority.initializationAdmission.recheck?.(c);
          assertCanRun();
        },
        assertCurrent: (c) => {
          assertCanRun();
          authority.initializationAdmission.assertCurrent(c);
        },
      },
      assertAdmissionCurrent,
      assertCanRun,
      settled: (outcome) => this.settleWake(ownerId, context, outcome),
      deferred: async () => {
        await this.serial(ownerId, async () => {
          const state = structuredClone(await this.load(ownerId)),
            row = this.record(state, record.id);
          if (
            row.revision !== context.revision ||
            row.activeWake?.runId !== context.runId ||
            row.activeWake.phase !== "admitted"
          )
            throw new Fault("BOT_RESPONSIBILITY_STALE");
          // This callback belongs only to the scheduler's unadmitted/native
          // deferral path. It cannot refund a check that has reached its gateway.
          if (row.sourceRuleState) {
            const active = this.active.get(this.key(ownerId, row.id));
            if (row.sourceRuleState.checkpoint || active?.context !== context || active.observedRun)
              throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
            row.sourceRuleState.activeCheck = null;
          }
          row.activeWake.runId = null;
          row.activeWake.phase = "scheduled";
          row.wakesUsed--;
          row.status = "waiting";
          const saved = await this.ports.schedule.inspect(scheduleId);
          if (!saved) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
          row.nextWakeAt = saved.at;
          await this.save(ownerId, state, check);
        });
      },
      release: () => {
        const key = this.key(ownerId, record.id);
        if (this.active.get(key)?.context === context) this.active.delete(key);
      },
    };
  }
  private assertContextCurrent(
    ownerId: string,
    context: BotsResponsibilityWakeContext,
    baseCheck: () => void,
  ) {
    baseCheck();
    const active = this.active.get(this.key(ownerId, context.responsibilityId));
    const record = this.states
      .get(ownerId)
      ?.records.find((row) => row.id === context.responsibilityId);
    if (
      active?.context !== context ||
      record?.revision !== context.revision ||
      record.activeWake?.id !== context.wakeId ||
      record.activeWake.runId !== context.runId ||
      record.activeWake.phase !== "admitted" ||
      record.desiredState !== "active"
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    // Initialization precedes the canonical foreground reservation. Once an
    // actual gateway/report observes the run, every retained synchronous fence
    // must continue to match that exact run, including at the output boundary.
    if (active.observedRun && this.ports.currentRun(record.target.agentId)?.runId !== context.runId)
      throw new Fault("BOT_RESPONSIBILITY_STALE");
  }
  async assertWakeCurrent(
    context: BotsResponsibilityWakeContext,
    requireRun = true,
  ): Promise<void> {
    const active = [...this.active.entries()].find(([, row]) => row.context === context);
    if (!active) throw new Fault("BOT_RESPONSIBILITY_STALE");
    context.assertCurrent();
    const ownerId = active[0].slice(0, active[0].length - context.responsibilityId.length - 1);
    const access = await this.ports.ownerAccess(ownerId);
    if (!access) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const state = await this.load(ownerId),
      record = this.record(state, context.responsibilityId);
    if (
      record.revision !== context.revision ||
      record.activeWake?.id !== context.wakeId ||
      record.activeWake.runId !== context.runId ||
      record.activeWake.phase !== "admitted" ||
      record.desiredState !== "active" ||
      context.expiresAt <= this.now()
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    // Source gateway calls this while owning its own metadata lane. Re-entering
    // source validation here would deadlock; the gateway intersects sources itself.
    await this.authority(access, record, false);
    context.assertCurrent();
    if (requireRun && this.ports.currentRun(record.target.agentId)?.runId !== context.runId)
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    if (requireRun) active[1].observedRun = true;
    context.assertCurrent();
  }
  async monitorContext(agentId: string): Promise<BotsResponsibilityWakeContext | null> {
    const run = this.ports.currentRun(agentId);
    if (!run) return null;
    const active = [...this.active.values()].find(
      (row) => row.context.target.agentId === agentId && row.context.runId === run.runId,
    );
    if (active) {
      await this.assertWakeCurrent(active.context);
      return active.context;
    }
    if (
      [...this.recognized.values()].some(
        (row) => row.agentId === agentId && row.runId === run.runId,
      )
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    return null;
  }
  /** A terminal report retry is a read of one exact committed receipt. Its
   * handler still reauthorizes original authority/source and final delivery. */
  mayReplayCommittedReport(agentId: string, raw: unknown): boolean {
    if (this.disposed || !raw || typeof raw !== "object") return false;
    const input = raw as Partial<BotsResponsibilityReportRequest>;
    if (
      Object.keys(input).some(
        (key) => !["id", "expectedRevision", "requestId", "report"].includes(key),
      ) ||
      !BotResponsibilityRequestIdSchema.safeParse(input.requestId).success ||
      !BotResponsibilityReportSchema.safeParse(input.report).success
    )
      return false;
    const runId = this.ports.currentRun(agentId)?.runId;
    if (!runId) return false;
    for (const [ownerId, state] of this.states) {
      if (this.poisoned.has(ownerId)) continue;
      const record = state.records.find(
        (row) =>
          row.id === input.id &&
          row.target.agentId === agentId &&
          row.revision === input.expectedRevision &&
          row.activeWake?.runId === runId,
      );
      if (!record?.activeWake) continue;
      const digest = hash(canonical({ ...input, runId, wakeId: record.activeWake.id }));
      if (
        state.receipts.some(
          (row) =>
            row.requestId === input.requestId &&
            row.recordId === record.id &&
            row.status === "committed" &&
            row.actor === `agent:${agentId}` &&
            row.digest === digest,
        )
      )
        return true;
    }
    return false;
  }
  /** Exact self-bound tool entry. Owner policy, foreign targets and lifecycle controls are absent. */
  async executeSelf(
    access: BotsResponsibilityAccess | null,
    raw: unknown,
  ): Promise<BotResponsibilitiesResult> {
    const current = await this.authorize(access);
    if (current.actor !== "agent" || !current.agentId) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const target = await this.ports.targetForAgent(current.agentId);
    if (!target || target.agentId !== current.agentId || target.serverId !== this.ports.serverId)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const parsed = BotResponsibilitiesRequestSchema.safeParse({
      ...(raw as object),
      target,
    });
    if (!parsed.success) throw new Fault("BOT_RESPONSIBILITY_INVALID");
    const request = parsed.data;
    if (request.action !== "snapshot" && request.action !== "create")
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    // A source-driven wake cannot mint another intent or escape its original
    // objective/cost/expiry ceiling by copying owner-sealed source descriptors.
    if (
      request.action === "create" &&
      (request.sourceRule || (await this.monitorContext(current.agentId)))
    )
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const result = await this.serial(current.ownerId, () =>
      this.executeSerial(current, request, true),
    );
    await this.authorize(current);
    await this.assertSelfDelivery(current, result);
    return result;
  }
  async assertSelfDelivery(
    access: BotsResponsibilityAccess | null,
    delivery: BotResponsibilitiesResult | BotsSourceRuleCheckResult,
  ): Promise<() => void> {
    const current = await this.authorize(access);
    if (current.actor !== "agent" || !current.agentId) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (delivery.type === "controls" || delivery.type === "control_receipt")
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const rows = returnedRecords(delivery);
    const checks: Array<() => void> = [];
    const reportOutput = this.reportOutputs.get(delivery);
    if (reportOutput) checks.push(reportOutput);
    for (const row of rows) {
      const record = this.record(await this.load(current.ownerId), row.id);
      if (record.target.agentId !== current.agentId || record.revision !== row.revision)
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      const authority = await this.authority(current, record);
      checks.push(() => {
        const latest = this.record(this.cached(current.ownerId), row.id);
        if (
          latest.target.agentId !== current.agentId ||
          latest.revision !== row.revision ||
          canonical(latest.target) !== canonical(row.target)
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
        authority.check();
      });
    }
    if (delivery.type === "source_check") {
      const monitor = await this.monitorContext(current.agentId);
      const { record, checkpoint, context } = this.sourceDeliveryCheckpoint(
        current,
        delivery,
        monitor,
        checks,
      );
      const checkpointDigest = checkpoint.digest;
      checks.push(() => {
        if (
          this.record(this.cached(current.ownerId), record.id).sourceRuleState?.checkpoint
            ?.digest !== checkpointDigest
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
      });
      if (delivery.observations.length) {
        if (!this.ports.sourceRules) throw new Fault("BOT_RESPONSIBILITY_STALE");
        const proof = await this.ports.sourceRules.check(current, context);
        this.assertRuleVector(checkpoint, proof);
        if (
          canonical(delivery.observations) !==
          canonical(
            proof.observations.map(({ slot, result: sourceResult }) => ({
              slot,
              result: sourceResult,
            })),
          )
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
        checks.push(proof.assertCurrent);
      }
    }
    return this.deliveryFence(current, checks);
  }
  private sourceDeliveryCheckpoint(
    current: BotsResponsibilityAccess,
    delivery: BotsSourceRuleCheckResult,
    context: BotsResponsibilityWakeContext | null,
    checks: Array<() => void>,
  ) {
    if (
      !context ||
      context.responsibilityId !== delivery.record.id ||
      context.rule?.checkId !== delivery.checkId
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    checks.push(context.assertCurrent);
    const record = this.record(this.cached(current.ownerId), delivery.record.id);
    const checkpoint = record.sourceRuleState?.checkpoint;
    if (
      !checkpoint ||
      checkpoint.check.checkId !== delivery.checkId ||
      checkpoint.kind !== delivery.decision ||
      checkpoint.triggerId !== delivery.triggerId
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    return { record, checkpoint, context };
  }
  private retainReportOutput(ownerId: string, id: string, result: BotResponsibilitiesResult) {
    const record = this.record(this.cached(ownerId), id),
      wake = record.activeWake;
    const key = this.key(ownerId, id),
      active = this.active.get(key);
    if (
      !wake?.runId ||
      !active ||
      active.context.runId !== wake.runId ||
      active.context.wakeId !== wake.id
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    const revision = record.revision,
      wakeId = wake.id,
      runId = wake.runId,
      agentId = record.target.agentId;
    const check = () => {
      const latest = this.record(this.cached(ownerId), id);
      if (
        this.disposed ||
        this.poisoned.has(ownerId) ||
        this.inhibited.has(key) ||
        this.active.get(key) !== active ||
        this.tokens.get(key) !== active.token ||
        latest.revision !== revision ||
        latest.activeWake?.id !== wakeId ||
        latest.activeWake.runId !== runId ||
        this.ports.currentRun(agentId)?.runId !== runId ||
        active.context.expiresAt <= this.now()
      )
        throw new Fault("BOT_RESPONSIBILITY_STALE");
    };
    check();
    this.reportOutputs.set(result, check);
  }
  private ruleVector(proof: BotsConnectionRuleCheckResult) {
    return proof.observations
      .map(({ slot, seal, actionId, effectSequence, fingerprint }) => ({
        slot,
        sourceSeal: seal,
        actionId,
        effectSequence,
        fingerprint,
      }))
      .sort((a, b) => {
        if (a.slot < b.slot) return -1;
        if (a.slot > b.slot) return 1;
        return 0;
      });
  }
  private assertRuleVector(
    checkpoint: BotsSourceRuleCheckpoint,
    proof: BotsConnectionRuleCheckResult,
  ) {
    if (
      canonical(checkpoint.check) !== canonical(proof.check) ||
      canonical(checkpoint.observations) !== canonical(this.ruleVector(proof))
    )
      throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
    proof.assertCurrent();
  }
  private async acknowledgeSourceRule(ownerId: string, id: string) {
    const gateway = this.ports.sourceRules;
    if (!gateway) throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
    await this.serial(ownerId, async () => {
      let state = structuredClone(await this.load(ownerId));
      const record = this.record(state, id),
        checkpoint = record.sourceRuleState?.checkpoint;
      if (!checkpoint || checkpoint.acknowledged || !checkpoint.completion) return;
      const completion = checkpoint.completion;
      const current = await this.ports.ownerAccess(ownerId);
      if (!current) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      await this.authorize(current, true);
      const assertCommitted = () => {
        if (this.disposed) throw new Fault("BOT_RESPONSIBILITY_UNAVAILABLE");
        if (this.poisoned.has(ownerId)) throw new Fault("BOT_RESPONSIBILITY_UNKNOWN");
        current.assertCurrent();
        const latest = this.record(this.cached(ownerId), id);
        const saved = latest.sourceRuleState?.checkpoint;
        const update = this.cached(ownerId).outbox.find((row) => row.id === completion.id);
        if (
          saved?.id !== checkpoint.id ||
          saved.digest !== checkpoint.digest ||
          canonical(saved.completion) !== canonical(completion) ||
          update?.digest !== completion.digest ||
          update.phase !== "delivered"
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
      assertCommitted();
      await gateway.acknowledge(current, {
        check: checkpoint.check,
        checkpointId: checkpoint.id,
        checkpointDigest: checkpoint.digest,
        completionId: completion.id,
        completionDigest: completion.digest,
        observations: checkpoint.observations,
        assertCommitted,
      });
      // This is owner-only metadata, not private data delivery or new admission.
      // An expired/revoked source must not strand an already committed ack. All
      // later private outputs obtain fresh original/source authority separately.
      await this.authorize(current, true);
      checkpoint.acknowledged = true;
      state = await this.save(ownerId, state, assertCommitted);
    });
  }
  /** One host-assigned collection/checkpoint per actual original-agent wake. */
  async checkSourceRule(
    access: BotsResponsibilityAccess | null,
    input: { id: string; expectedRevision: number },
    signal?: AbortSignal,
  ): Promise<BotsSourceRuleCheckResult> {
    const current = await this.authorize(access),
      gateway = this.ports.sourceRules;
    if (current.actor !== "agent" || !current.agentId || !gateway)
      throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const context = await this.monitorContext(current.agentId);
    if (
      !context?.rule ||
      context.responsibilityId !== input.id ||
      context.revision !== input.expectedRevision
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    const observations = await this.serial(current.ownerId, async () => {
      const state = structuredClone(await this.load(current.ownerId)),
        record = this.record(state, input.id);
      const rule = record.sourceRuleState;
      if (!record.sourceRule || !rule) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      await this.assertWakeCurrent(context);
      if (signal?.aborted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      if (rule.checkpoint?.acknowledged) return [];
      const proof = await gateway.check(current, context, signal);
      if (
        canonical(proof.check) !==
        canonical({
          responsibilityId: context.responsibilityId,
          revision: context.revision,
          wakeId: context.wakeId,
          runId: context.runId,
          policyDigest: context.rule!.policyDigest,
          checkId: context.rule!.checkId,
        })
      )
        throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
      await this.assertWakeCurrent(context);
      if (signal?.aborted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      if (rule.checkpoint) this.assertRuleVector(rule.checkpoint, proof);
      else {
        if (context.rule!.deadlineAt <= this.now()) throw new Fault("BOT_RESPONSIBILITY_STALE");
        const decision = compareSourceRuleObservation({
          policyDigest: rule.policyDigest,
          previous: rule.baseline,
          expectedSlots: context.rule!.sourceSlots.map(({ slot, sourceSeal }) => ({
            slot,
            seal: sourceSeal,
          })),
          observations: proof.observations,
        });
        const identity = {
          check: proof.check,
          kind: decision.kind,
          observations: this.ruleVector(proof),
        };
        const checkpointDigest = hash(canonical(identity));
        const checkpoint: BotsSourceRuleCheckpoint = {
          ...identity,
          id: `source-checkpoint-${checkpointDigest}`,
          digest: checkpointDigest,
          triggerId: decision.kind === "changed" ? `source-trigger-${checkpointDigest}` : null,
          completion: null,
          acknowledged: false,
        };
        rule.baseline = decision.baseline;
        rule.checkpoint = checkpoint;
        if (decision.kind !== "changed") {
          applyReport(
            state,
            record,
            context,
            checkpoint.id,
            {
              kind: "quiet",
              summary:
                decision.kind === "initial-baseline"
                  ? "Source baseline recorded."
                  : "No source changes.",
              progress: record.progress,
              coverage: {
                complete: true,
                checkedAt: new Date(this.now()).toISOString(),
                cursor: null,
                evidence: [`Host verified ${proof.observations.length} complete source snapshots.`],
              },
            },
            this.now(),
          );
          const update = state.outbox.at(-1)!;
          checkpoint.completion = { id: update.id, digest: update.digest };
        }
        await this.save(current.ownerId, state, () => {
          current.assertCurrent();
          context.assertCurrent();
          decision.assertCurrent();
          proof.assertCurrent();
          if (signal?.aborted || context.rule!.deadlineAt <= this.now())
            throw new Fault("BOT_RESPONSIBILITY_STALE");
        });
      }
      return rule.checkpoint!.kind === "changed"
        ? proof.observations.map(({ slot, result }) => ({ slot, result }))
        : [];
    });
    const checkpoint = this.record(this.cached(current.ownerId), input.id).sourceRuleState!
      .checkpoint!;
    if (checkpoint.completion) {
      await this.flushOutbox(current.ownerId);
      await this.acknowledgeSourceRule(current.ownerId, input.id);
    }
    const record = this.record(this.cached(current.ownerId), input.id);
    const result: BotsSourceRuleCheckResult = {
      type: "source_check",
      record: publicRecord(record),
      checkId: checkpoint.check.checkId,
      decision: checkpoint.kind,
      triggerId: checkpoint.triggerId,
      observations,
    };
    const check = await this.assertSelfDelivery(current, result);
    if (signal?.aborted) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    check();
    return result;
  }
  async requestNextWake(
    access: BotsResponsibilityAccess | null,
    input: {
      id: string;
      requestId: string;
      expectedRevision: number;
      nextWakeAt: string;
    },
  ) {
    const current = await this.authorize(access);
    if (current.actor !== "agent" || !current.agentId) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (
      !BotResponsibilityRequestIdSchema.safeParse(input.requestId).success ||
      !Number.isFinite(Date.parse(input.nextWakeAt))
    )
      throw new Fault("BOT_RESPONSIBILITY_INVALID");
    const context = await this.monitorContext(current.agentId);
    if (
      !context ||
      context.responsibilityId !== input.id ||
      context.revision !== input.expectedRevision
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    return this.serial(current.ownerId, async () => {
      let state = structuredClone(await this.load(current.ownerId)),
        record = this.record(state, input.id);
      if (record.sourceRule) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      const digest = hash(
        canonical({
          ...input,
          action: "self_next_wake",
          wakeId: context.wakeId,
        }),
      );
      const existing = this.receipt(state, input.requestId, digest, current);
      if (existing?.status === "committed") return this.result(state, record);
      await this.assertWakeCurrent(context);
      this.checkBudget(record, input.nextWakeAt);
      if (record.pendingNextWakeAt) throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
      record.pendingNextWakeAt = input.nextWakeAt;
      this.addReceipt(state, input.requestId, digest, record, current).status = "committed";
      state = await this.save(current.ownerId, state, context.assertCurrent);
      return this.result(state, this.record(state, record.id));
    });
  }
  /** Ordinary restart continuation cannot run a responsibility wake without its frozen context. */
  async permitsAgentRestart(ownerId: string, agentId: string): Promise<boolean> {
    const state = await this.load(ownerId);
    return !state.records.some(
      (record) =>
        record.target.agentId === agentId &&
        (record.activeWake?.phase === "admitted" || record.activeWake?.phase === "unknown"),
    );
  }
  private async settleWake(
    ownerId: string,
    context: BotsResponsibilityWakeContext,
    outcome: "succeeded" | "failed",
  ) {
    await this.serial(ownerId, async () => {
      let state = structuredClone(await this.load(ownerId));
      let record = this.record(state, context.responsibilityId);
      if (
        record.revision !== context.revision ||
        record.activeWake?.runId !== context.runId ||
        record.activeWake.phase !== "admitted"
      )
        return;
      record.activeWake.phase = outcome === "failed" ? "unknown" : "settled";
      if (outcome === "failed" || record.reportedWakeId !== context.wakeId) {
        record.status = "recovery_required";
        this.recoveryUpdate(state, record, context.runId);
      } else if (record.status === "working") record.status = "waiting";
      const access = await this.ports.ownerAccess(ownerId);
      if (!access) throw new Fault("BOT_RESPONSIBILITY_DENIED");
      const authority = await this.authority(access, record);
      this.settleSourceRuleState(state, record, context, outcome);
      if (
        record.pendingNextWakeAt &&
        record.status === "waiting" &&
        record.desiredState === "active"
      ) {
        const at = record.pendingNextWakeAt;
        record.pendingNextWakeAt = null;
        record.revision++;
        this.prepareWake(record, at);
        state = await this.save(ownerId, state, authority.check);
        record = this.record(state, record.id);
        await this.reserve(access, record, authority.check);
      }
      await this.save(ownerId, state, authority.check);
    });
    await this.flushOutbox(ownerId);
  }
  private settleSourceRuleState(
    state: BotsResponsibilityState,
    record: StoredResponsibility,
    context: BotsResponsibilityWakeContext,
    outcome: "succeeded" | "failed",
  ) {
    if (record.sourceRule && record.sourceRuleState) {
      const rule = record.sourceRuleState,
        checkpoint = rule.checkpoint;
      // Failure, an unreported change or an uncertain metadata acknowledgement
      // cannot create a new check identity or spend another source read.
      if (
        outcome === "succeeded" &&
        record.status === "waiting" &&
        record.reportedWakeId === context.wakeId &&
        checkpoint?.acknowledged &&
        record.desiredState === "active"
      ) {
        const next = sourceRuleNextCheck({
          policy: record.sourceRule,
          decision: checkpoint.kind,
          unchangedCount: rule.unchangedCount,
          wakesUsed: record.wakesUsed,
          maxWakes: record.budget.maxWakes,
          expiresAt: new Date(context.expiresAt).toISOString(),
          now: this.now(),
        });
        if (next.kind === "next") {
          rule.unchangedCount = next.unchangedCount;
          record.pendingNextWakeAt = next.at;
        } else {
          record.desiredState = "paused";
          record.status = "paused";
          record.progress = `Source checks stopped: ${next.reason}.`;
        }
      } else if (record.status === "waiting" && !checkpoint?.acknowledged) {
        record.status = "recovery_required";
        this.recoveryUpdate(state, record, context.runId);
      }
    }
  }
  private recoveryUpdate(
    state: BotsResponsibilityState,
    record: StoredResponsibility,
    runId: string,
  ) {
    const id = `${RESPONSIBILITY_ID_PREFIX}recovery-${record.activeWake!.id}`;
    if (state.outbox.some((row) => row.id === id)) return;
    reserveOutboxSlot(state);
    const report = {
      kind: "unknown" as const,
      summary:
        "This responsibility needs review. The last wake did not confirm its outcome; inspect the existing run before retrying.",
      progress: record.progress,
      coverage: null,
    };
    state.outbox.push({
      id,
      recordId: record.id,
      revision: record.revision,
      runId,
      digest: hash(canonical({ id, report })),
      report,
      attention: true,
      phase: "pending",
    });
  }
  /** Canonical scheduler's failed-claim receipt, including a denial before beginWake returns. */
  async observeFailedWake(ownerId: string, scheduleId: string, runId: string) {
    await this.serial(ownerId, async () => {
      const state = structuredClone(await this.load(ownerId)),
        record = state.records.find((row) => row.scheduleId === scheduleId);
      if (
        !record ||
        record.desiredState !== "active" ||
        !record.activeWake ||
        record.activeWake.revision !== record.revision
      )
        return;
      const saved = await this.ports.schedule.inspect(scheduleId);
      if (!saved || !saved.runs.some((row) => row.id === runId && row.status === "failed"))
        throw new Fault("BOT_RESPONSIBILITY_STALE");
      record.activeWake.runId = runId;
      record.activeWake.phase = "unknown";
      record.status = "recovery_required";
      record.nextWakeAt = null;
      this.recognized.set(this.key(ownerId, record.id), {
        agentId: record.target.agentId,
        runId,
      });
      this.recoveryUpdate(state, record, runId);
      await this.save(ownerId, state, () => {});
    });
    await this.flushOutbox(ownerId);
  }
  async report(access: BotsResponsibilityAccess | null, request: BotsResponsibilityReportRequest) {
    const current = await this.authorize(access);
    if (current.actor !== "agent" || !current.agentId) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    if (!BotResponsibilityRequestIdSchema.safeParse(request.requestId).success)
      throw new Fault("BOT_RESPONSIBILITY_INVALID");
    const parsed = BotResponsibilityReportSchema.safeParse(request.report);
    if (!parsed.success) throw new Fault("BOT_RESPONSIBILITY_INVALID");
    const report = parsed.data;
    // A lost final-report acknowledgement remains replayable by the same observed run.
    const savedState = await this.load(current.ownerId),
      savedRecord = this.record(savedState, request.id);
    const savedReceipt = savedState.receipts.find((row) => row.requestId === request.requestId);
    if (savedReceipt) {
      const wake = savedRecord.activeWake;
      const digest = hash(canonical({ ...request, report, runId: wake?.runId, wakeId: wake?.id }));
      this.receipt(savedState, request.requestId, digest, current);
      if (savedReceipt.status === "committed") {
        if (
          savedRecord.revision !== request.expectedRevision ||
          this.ports.currentRun(current.agentId)?.runId !== wake?.runId
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
        const replay = this.result(savedState, savedRecord);
        this.retainReportOutput(current.ownerId, request.id, replay);
        await this.authority(current, savedRecord);
        await this.flushOutbox(current.ownerId);
        if (savedRecord.sourceRule) await this.acknowledgeSourceRule(current.ownerId, request.id);
        const check = await this.assertSelfDelivery(current, replay);
        check();
        return replay;
      }
    }
    const context = await this.monitorContext(current.agentId);
    if (
      !context ||
      context.responsibilityId !== request.id ||
      context.revision !== request.expectedRevision
    )
      throw new Fault("BOT_RESPONSIBILITY_STALE");
    await this.assertWakeCurrent(context);
    const result = await this.serial(current.ownerId, async () => {
      let state = structuredClone(await this.load(current.ownerId)),
        record = this.record(state, request.id);
      const digest = hash(
        canonical({
          ...request,
          report,
          runId: context.runId,
          wakeId: context.wakeId,
        }),
      );
      const receipt = this.receipt(state, request.requestId, digest, current);
      if (receipt?.status === "committed") return this.result(state, record);
      await this.assertWakeCurrent(context);
      current.assertCurrent();
      validateCoverageReport(report);
      const checkpoint = record.sourceRuleState?.checkpoint;
      let ruleProof: BotsConnectionRuleCheckResult | undefined;
      if (record.sourceRule) {
        if (checkpoint?.completion) throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
        if (
          report.coverage?.complete ||
          report.kind === "quiet" ||
          report.kind === "meaningful" ||
          report.kind === "final"
        ) {
          if (
            !checkpoint ||
            checkpoint.check.wakeId !== context.wakeId ||
            checkpoint.kind !== "changed" ||
            report.kind === "quiet" ||
            !report.coverage?.complete ||
            !this.ports.sourceRules
          )
            throw new Fault("BOT_RESPONSIBILITY_DENIED");
          ruleProof = await this.ports.sourceRules.check(current, context);
          this.assertRuleVector(checkpoint, ruleProof);
        }
      }
      await this.ports.assertReport(
        current,
        publicRecord(record),
        context,
        report,
        context.assertCurrent,
      );
      await this.assertWakeCurrent(context);
      current.assertCurrent();
      applyReport(state, record, context, request.requestId, report, this.now());
      if (checkpoint) {
        const update = state.outbox.at(-1)!;
        checkpoint.completion = { id: update.id, digest: update.digest };
      }
      const committedReceipt = this.addReceipt(state, request.requestId, digest, record, current);
      committedReceipt.status = "committed";
      const authority = await this.authority(current, record);
      const check = () => {
        authority.check();
        context.assertCurrent();
        ruleProof?.assertCurrent();
      };
      state = await this.save(current.ownerId, state, check);
      return this.result(state, this.record(state, record.id));
    });
    this.retainReportOutput(current.ownerId, request.id, result);
    await this.flushOutbox(current.ownerId);
    if (savedRecord.sourceRule) await this.acknowledgeSourceRule(current.ownerId, request.id);
    const check = await this.assertSelfDelivery(current, result);
    check();
    return result;
  }
  /** Explicit owner/startup reconciliation; no timer, hidden prompt or provider replay. */
  flushOutbox(ownerId: string): Promise<void> {
    // Separate from the state lane: delivery awaits that lane to acknowledge
    // committed rows. Serialize whole flushes so attention cannot replay A,B,A,B.
    const result = (this.deliveryTails.get(ownerId) ?? Promise.resolve()).then(() =>
      this.flushOwnerOutbox(ownerId),
    );
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    this.deliveryTails.set(ownerId, settled);
    void settled.then(() => {
      if (this.deliveryTails.get(ownerId) === settled) this.deliveryTails.delete(ownerId);
      return undefined;
    });
    return result;
  }
  private async flushOwnerOutbox(ownerId: string) {
    const access = await this.ports.ownerAccess(ownerId);
    if (!access) throw new Fault("BOT_RESPONSIBILITY_DENIED");
    const pending = (await this.load(ownerId)).outbox.filter((row) => row.phase !== "delivered");
    for (const update of pending) {
      const latest = (await this.load(ownerId)).outbox.find((row) => row.id === update.id);
      if (!latest || latest.phase === "delivered") continue;
      if (latest.digest !== update.digest) throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
      let authorityCheck: (() => void) | undefined;
      const checkAsync = async () => {
        authorityCheck = undefined;
        const record = this.record(await this.load(ownerId), update.recordId);
        if (
          record.revision !== update.revision ||
          record.desiredState === "paused" ||
          this.inhibited.has(this.key(ownerId, record.id))
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
        const authority = await this.authority(access, record);
        authority.check();
        authorityCheck = authority.check;
      };
      const record = this.record(await this.load(ownerId), update.recordId);
      const token = this.token(ownerId, record.id);
      const check = () => {
        if (!authorityCheck) throw new Fault("BOT_RESPONSIBILITY_STALE");
        authorityCheck();
        access.assertCurrent();
        if (
          this.token(ownerId, record.id) !== token ||
          this.inhibited.has(this.key(ownerId, record.id))
        )
          throw new Fault("BOT_RESPONSIBILITY_STALE");
      };
      try {
        await checkAsync();
        check();
        await this.ports.delivery.deliver(
          publicRecord(record),
          structuredClone(update),
          checkAsync,
          check,
        );
        await checkAsync();
        check();
        await this.serial(ownerId, async () => {
          const state = structuredClone(await this.load(ownerId)),
            row = state.outbox.find((r) => r.id === update.id);
          if (!row || row.digest !== update.digest) throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
          row.phase = "delivered";
          delete row.blockedCode;
          await this.save(ownerId, state, check);
        });
      } catch (error) {
        let code = "";
        if (error instanceof Error) {
          code = error.message;
          if ("code" in error && typeof error.code === "string") code = error.code;
        }
        if (
          ![
            "BOT_RESPONSIBILITY_STALE",
            "BOT_RESPONSIBILITY_DENIED",
            "BOT_CONNECTIONS_DENIED",
            "BOT_CONNECTIONS_CHANGED",
            "BOT_CONNECTIONS_EXPIRED",
            "BOT_RUNTIME_PAUSED",
          ].includes(code)
        )
          throw error;
        // Retain exact old content privately; a scope change never authorizes its
        // delivery. It must not starve unrelated current responsibility updates.
        await this.serial(ownerId, async () => {
          const state = structuredClone(await this.load(ownerId)),
            row = state.outbox.find((r) => r.id === update.id);
          if (!row || row.digest !== update.digest) throw new Fault("BOT_RESPONSIBILITY_CONFLICT");
          if (row.phase === "delivered") return;
          row.phase = "blocked";
          row.blockedCode = code;
          await this.save(ownerId, state, access.assertCurrent);
        });
      }
    }
    // Bounded, local metadata reconciliation also works after the old run has
    // ended or the host has restarted. It never recollects source data.
    const state = await this.load(ownerId);
    for (const record of state.records) {
      const checkpoint = record.sourceRuleState?.checkpoint;
      if (
        checkpoint?.completion &&
        !checkpoint.acknowledged &&
        state.outbox.some(
          (row) =>
            row.id === checkpoint.completion!.id &&
            row.digest === checkpoint.completion!.digest &&
            row.phase === "delivered",
        )
      )
        await this.acknowledgeSourceRule(ownerId, record.id);
    }
  }
}
