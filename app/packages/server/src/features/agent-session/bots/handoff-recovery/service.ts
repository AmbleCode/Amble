import {
  HANDOFF_RECOVERY_ITEMS_MAX,
  BotHandoffRecoveryRequestSchema,
  type BotHandoffRecoveryOutcome,
  type BotHandoffRecoveryReason,
  type BotHandoffRecoveryRequest,
  type BotHandoffRecoveryResult,
  type BotHandoffRecoveryStatus,
  type BotHandoffRecoveryTarget,
} from "@getpaseo/protocol/bot-handoff-recovery";
import { BotHandoffError, type BotHandoffEnvelope } from "../bot-escalation/index.js";
import { HANDOFF_RECOVERY_MAX_RECORDS, type HandoffLedgerRecord } from "./store.js";

export type BotHandoffRecoveryErrorCode =
  | "DENIED"
  | "INVALID"
  | "NOT_FOUND"
  | "STALE"
  | "ACKNOWLEDGE_REQUIRED"
  | "NOT_ALLOWED"
  | "LIMIT"
  | "DONE"
  | "STOP_FAILED"
  | "FAILED"
  | "UNAVAILABLE";

export class BotHandoffRecoveryError extends Error {
  constructor(readonly code: BotHandoffRecoveryErrorCode) {
    super(`BOT_HANDOFF_RECOVERY_${code}`);
    this.name = "BotHandoffRecoveryError";
  }
}

export interface HandoffRecoveryPartyInfo {
  agentId: string;
  botId: string | null;
  name: string;
  projectIds: readonly string[];
}

export interface HandoffRecoveryLive {
  state: "working" | "waiting_for_you" | "failed" | "idle" | "unknown";
}

export interface HandoffRecoveryDeliveryRequest {
  action: "retry" | "reassign" | "resume";
  handoffId: string;
  askerAgentId: string;
  askerName: string | null;
  targetAgentId: string;
  /** For a reassign, the Bot the handoff previously pointed at. */
  previousTargetAgentId?: string;
  rootAgentId: string;
  depth: number;
  task: string;
  constraints?: string;
  expectedAnswerShape?: string;
}

export interface BotHandoffRecoveryPorts {
  store: {
    load(): Promise<HandoffLedgerRecord[]>;
    save(records: readonly HandoffLedgerRecord[]): Promise<void>;
  };
  /** Current Bot ids, names and project rooms for the agents a record names. */
  describe(agentIds: readonly string[]): Promise<ReadonlyMap<string, HandoffRecoveryPartyInfo>>;
  /** Live state of the target agent, never starting or resuming it. */
  live(agentId: string): Promise<HandoffRecoveryLive>;
  /** Bots the asker may still hand this work to, by the same limits as its handoff tool. */
  targets(
    askerAgentId: string,
    targetAgentId: string,
  ): Promise<readonly BotHandoffRecoveryTarget[]>;
  /** Host-checked delivery through `ChordsBotHardening.recoverHandoff`. */
  deliver(input: HandoffRecoveryDeliveryRequest): Promise<{ runToken?: string | null } | void>;
  /** Stop the exact observed target run, or report it already left. */
  stopRun(
    targetAgentId: string,
    runToken: string,
  ): Promise<"settled" | "not_running" | "not_current" | "refused">;
  now?(): number;
  log?(entry: Record<string, unknown>, message: string): void;
}

interface RememberedAction {
  at: number;
  action: string;
  handoffId: string;
  outcome: BotHandoffRecoveryOutcome | null;
}

const MAX_REMEMBERED_ACTIONS = 200;

const trimmed = (record: Pick<HandoffLedgerRecord, "id">, records: HandoffLedgerRecord[]) => {
  if (records.length <= HANDOFF_RECOVERY_MAX_RECORDS) return;
  // Prefer dropping the oldest finished entries; never drop the active work first.
  const removable = [...records].sort((a, b) => {
    const activeA = a.outcome === "open" || a.paused ? 1 : 0;
    const activeB = b.outcome === "open" || b.paused ? 1 : 0;
    return activeA - activeB || a.updatedAt - b.updatedAt;
  });
  for (const drop of removable) {
    if (records.length <= HANDOFF_RECOVERY_MAX_RECORDS) break;
    if (drop.id === record.id) continue;
    const index = records.findIndex((row) => row.id === drop.id);
    if (index >= 0) records.splice(index, 1);
  }
};

function toRecoveryError(error: unknown): BotHandoffRecoveryError {
  if (error instanceof BotHandoffRecoveryError) return error;
  if (error instanceof BotHandoffError) {
    switch (error.code) {
      case "BOT_HANDOFF_DENIED":
      case "BOT_HANDOFF_TARGET_NOT_ALLOWED":
      case "BOT_HANDOFF_SELF":
        return new BotHandoffRecoveryError("NOT_ALLOWED");
      case "BOT_HANDOFF_DISABLED":
      case "BOT_HANDOFF_DEPTH_EXCEEDED":
      case "BOT_HANDOFF_RUN_CAP_EXCEEDED":
      case "BOT_HANDOFF_CHAIN_EXCEEDED":
      case "BOT_HANDOFF_DUPLICATE":
      case "BOT_HANDOFF_REPLY_TO_ASKER":
        return new BotHandoffRecoveryError("LIMIT");
      case "BOT_HANDOFF_DELIVERY_FAILED":
        return new BotHandoffRecoveryError("FAILED");
    }
  }
  return new BotHandoffRecoveryError("UNAVAILABLE");
}

function deliveryFailed(error: unknown): boolean {
  return error instanceof BotHandoffError && error.code === "BOT_HANDOFF_DELIVERY_FAILED";
}

function targetRunning(live: HandoffRecoveryLive): boolean {
  return live.state === "working" || live.state === "waiting_for_you";
}

function statusFor(
  record: HandoffLedgerRecord,
  live: HandoffRecoveryLive,
): { status: BotHandoffRecoveryStatus; reason: BotHandoffRecoveryReason } {
  if (record.outcome === "answered") return { status: "answered", reason: "replied" };
  if (record.paused) return { status: "paused", reason: "paused" };
  if (record.outcome === "failed")
    return {
      status: "failed",
      reason: record.deliveryFailed ? "delivery_failed" : "run_failed",
    };
  if (live.state === "failed") return { status: "failed", reason: "run_failed" };
  const reason: BotHandoffRecoveryReason =
    live.state === "working"
      ? "working"
      : live.state === "waiting_for_you"
        ? "waiting_for_you"
        : "no_reply";
  return { status: "waiting", reason };
}

/**
 * Owner view and recovery of Bot-to-Bot handoffs on this computer. All state and names are
 * host-owned; the request names only a handoff id and, for a move, a target Bot. Retry and
 * reassign go through `ports.deliver`, which applies the existing handoff limits, permissions and
 * exchange cap. Every mutation checks its revision and dedupes its action id.
 */
export class BotHandoffRecoveryService {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly actions = new Map<string, RememberedAction>();
  private readonly now: () => number;

  constructor(private readonly ports: BotHandoffRecoveryPorts) {
    this.now = ports.now ?? Date.now;
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.then(work);
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async load(): Promise<HandoffLedgerRecord[]> {
    try {
      return await this.ports.store.load();
    } catch (error) {
      this.ports.log?.(
        { code: "BOT_HANDOFF_RECOVERY_LEDGER_UNREADABLE", error: String(error) },
        "Handoff recovery ledger could not be read",
      );
      throw new BotHandoffRecoveryError("UNAVAILABLE");
    }
  }

  private async save(records: readonly HandoffLedgerRecord[]): Promise<void> {
    try {
      await this.ports.store.save(records);
    } catch (error) {
      this.ports.log?.(
        { code: "BOT_HANDOFF_RECOVERY_LEDGER_UNWRITABLE", error: String(error) },
        "Handoff recovery ledger could not be saved",
      );
      throw new BotHandoffRecoveryError("UNAVAILABLE");
    }
  }

  private rememberAction(actionId: string, entry: Omit<RememberedAction, "at">): void {
    this.actions.set(actionId, { at: this.now(), ...entry });
    while (this.actions.size > MAX_REMEMBERED_ACTIONS) {
      const oldest = this.actions.keys().next().value;
      if (oldest === undefined) break;
      this.actions.delete(oldest);
    }
  }

  private async describeAll(
    records: readonly HandoffLedgerRecord[],
  ): Promise<ReadonlyMap<string, HandoffRecoveryPartyInfo>> {
    const agentIds = [
      ...new Set(records.flatMap((record) => [record.askerAgentId, record.targetAgentId])),
    ];
    try {
      return await this.ports.describe(agentIds);
    } catch {
      return new Map();
    }
  }

  private async itemFor(
    record: HandoffLedgerRecord,
    described: ReadonlyMap<string, HandoffRecoveryPartyInfo>,
    projectId?: string,
  ): Promise<BotHandoffRecoveryResult["items"][number] | null> {
    const fromInfo = described.get(record.askerAgentId);
    const toInfo = described.get(record.targetAgentId);
    if (
      projectId &&
      !fromInfo?.projectIds.includes(projectId) &&
      !toInfo?.projectIds.includes(projectId)
    )
      return null;
    const live = await this.ports
      .live(record.targetAgentId)
      .catch((): HandoffRecoveryLive => ({ state: "unknown" }));
    let targets: BotHandoffRecoveryTarget[] = [];
    try {
      targets = [...(await this.ports.targets(record.askerAgentId, record.targetAgentId))].slice(
        0,
        64,
      );
    } catch {
      targets = [];
    }
    return {
      id: record.id,
      revision: record.revision,
      from: {
        agentId: record.askerAgentId,
        botId: fromInfo?.botId ?? null,
        name: fromInfo?.name || record.askerName || "Bot",
      },
      to: {
        agentId: record.targetAgentId,
        botId: toInfo?.botId ?? null,
        name: toInfo?.name || record.targetName || "Bot",
      },
      task: record.task,
      ...statusFor(record, live),
      ran: record.hasRun || targetRunning(live),
      lastProgress: record.lastProgress,
      attempts: record.attempts.length,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      targets,
    };
  }

  private async buildItems(
    records: readonly HandoffLedgerRecord[],
    projectId?: string,
  ): Promise<BotHandoffRecoveryResult["items"]> {
    const visible = records.filter((record) => record.outcome !== "answered");
    if (visible.length === 0) return [];
    const described = await this.describeAll(visible);
    const items: BotHandoffRecoveryResult["items"] = [];
    for (const record of visible) {
      const item = await this.itemFor(record, described, projectId);
      if (item) items.push(item);
    }
    const weight: Record<BotHandoffRecoveryStatus, number> = {
      failed: 0,
      paused: 1,
      waiting: 2,
      answered: 3,
    };
    items.sort((a, b) => weight[a.status] - weight[b.status] || b.updatedAt - a.updatedAt);
    return items.slice(0, HANDOFF_RECOVERY_ITEMS_MAX);
  }

  /** Host event: a handoff prompt was delivered. */
  recordDelivered(input: {
    assignmentId: string;
    targetAgentId: string;
    runToken?: string | null;
    envelope: BotHandoffEnvelope;
    reused: boolean;
  }): Promise<void> {
    return this.applyEvent((records) => {
      const { assignmentId, targetAgentId, envelope } = input;
      const at = this.now();
      const attempt = {
        at,
        kind: "handoff" as const,
        targetAgentId,
        outcome: "delivered" as const,
        progress: null,
      };
      const existing = records.find((record) => record.id === assignmentId);
      if (existing) {
        existing.revision += 1;
        existing.askerAgentId = envelope.askerAgentId;
        existing.askerName = envelope.askerName;
        existing.targetAgentId = targetAgentId;
        existing.targetName = null;
        existing.targetRunToken = input.runToken ?? null;
        existing.rootAgentId = envelope.rootAgentId;
        existing.depth = envelope.depth;
        existing.task = envelope.task;
        if (envelope.constraints !== undefined) existing.constraints = envelope.constraints;
        else delete existing.constraints;
        if (envelope.expectedAnswerShape !== undefined)
          existing.expectedAnswerShape = envelope.expectedAnswerShape;
        else delete existing.expectedAnswerShape;
        existing.outcome = "open";
        existing.paused = false;
        existing.deliveryFailed = false;
        existing.hasRun = false;
        existing.lastProgress = null;
        existing.attempts.push(attempt);
        existing.updatedAt = at;
        existing.finishedAt = null;
        trimmed(existing, records);
        return;
      }
      records.push({
        id: assignmentId,
        revision: 1,
        askerAgentId: envelope.askerAgentId,
        askerName: envelope.askerName,
        targetAgentId,
        targetName: null,
        targetRunToken: input.runToken ?? null,
        rootAgentId: envelope.rootAgentId,
        depth: envelope.depth,
        task: envelope.task,
        ...(envelope.constraints !== undefined ? { constraints: envelope.constraints } : {}),
        ...(envelope.expectedAnswerShape !== undefined
          ? { expectedAnswerShape: envelope.expectedAnswerShape }
          : {}),
        outcome: "open",
        paused: false,
        deliveryFailed: false,
        hasRun: false,
        lastProgress: null,
        attempts: [attempt],
        createdAt: at,
        updatedAt: at,
        finishedAt: null,
      });
    });
  }

  /** Host event: a handoff prompt could not be delivered. */
  recordDeliveryFailed(input: {
    assignmentId: string;
    targetAgentId: string;
    envelope: BotHandoffEnvelope;
  }): Promise<void> {
    return this.applyEvent((records) => {
      const { assignmentId, targetAgentId, envelope } = input;
      const at = this.now();
      const attempt = {
        at,
        kind: "handoff" as const,
        targetAgentId,
        outcome: "failed" as const,
        progress: null,
      };
      const existing = records.find((record) => record.id === assignmentId);
      if (existing) {
        existing.revision += 1;
        existing.outcome = "failed";
        existing.deliveryFailed = true;
        existing.hasRun = false;
        existing.lastProgress = null;
        existing.attempts.push(attempt);
        existing.updatedAt = at;
        existing.finishedAt = at;
        return;
      }
      records.push({
        id: assignmentId,
        revision: 1,
        askerAgentId: envelope.askerAgentId,
        askerName: envelope.askerName,
        targetAgentId,
        targetName: null,
        targetRunToken: null,
        rootAgentId: envelope.rootAgentId,
        depth: envelope.depth,
        task: envelope.task,
        ...(envelope.constraints !== undefined ? { constraints: envelope.constraints } : {}),
        ...(envelope.expectedAnswerShape !== undefined
          ? { expectedAnswerShape: envelope.expectedAnswerShape }
          : {}),
        outcome: "failed",
        paused: false,
        deliveryFailed: true,
        hasRun: false,
        lastProgress: null,
        attempts: [attempt],
        createdAt: at,
        updatedAt: at,
        finishedAt: at,
      });
    });
  }

  /** Host event: the target's turn ended. Only the newest open handoff for that target changes. */
  recordTargetFinished(
    agentId: string,
    result: { outcome: "completed" | "failed"; progress: string },
  ): Promise<void> {
    return this.applyEvent((records) => {
      const record = [...records]
        .filter((row) => row.targetAgentId === agentId && row.outcome === "open")
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      if (!record) return;
      const at = this.now();
      const progress = result.progress.trim().slice(0, 1000) || null;
      record.hasRun = true;
      record.targetRunToken = null;
      record.lastProgress = progress;
      record.outcome = result.outcome === "completed" ? "answered" : "failed";
      record.deliveryFailed = false;
      record.revision += 1;
      record.updatedAt = at;
      record.finishedAt = at;
      const attempt = record.attempts
        .toReversed()
        .find((row) => row.targetAgentId === agentId && row.outcome === "delivered");
      if (attempt) attempt.progress = progress;
    });
  }

  private applyEvent(change: (records: HandoffLedgerRecord[]) => void): Promise<void> {
    return this.serialize(async () => {
      const records = await this.load();
      change(records);
      await this.save(records);
    });
  }

  private async readItems(projectId?: string): Promise<BotHandoffRecoveryResult> {
    await this.tail;
    const records = await this.load();
    return {
      type: "handoffs",
      items: await this.buildItems(records, projectId),
      outcome: null,
      handoffId: null,
    };
  }

  async execute(
    access: { ownerAllowed(): boolean },
    rawRequest: unknown,
  ): Promise<BotHandoffRecoveryResult> {
    if (!access.ownerAllowed()) throw new BotHandoffRecoveryError("DENIED");
    const parsed = BotHandoffRecoveryRequestSchema.safeParse(rawRequest);
    if (!parsed.success) throw new BotHandoffRecoveryError("INVALID");
    const request = parsed.data;
    try {
      if (request.action === "list") return await this.readItems(request.projectId);
      return await this.serialize(() => this.mutate(request));
    } catch (error) {
      throw toRecoveryError(error);
    }
  }

  private async mutate(
    request: Exclude<BotHandoffRecoveryRequest, { action: "list" }>,
  ): Promise<BotHandoffRecoveryResult> {
    const prior = this.actions.get(request.actionId);
    if (prior) {
      if (prior.action !== request.action || prior.handoffId !== request.handoffId)
        throw new BotHandoffRecoveryError("INVALID");
      return {
        type: "handoffs",
        items: await this.buildItems(await this.load(), request.projectId),
        outcome: prior.outcome,
        handoffId: prior.handoffId,
      };
    }
    const records = await this.load();
    const record = records.find((row) => row.id === request.handoffId);
    if (!record) throw new BotHandoffRecoveryError("NOT_FOUND");
    if (record.revision !== request.expectedRevision) throw new BotHandoffRecoveryError("STALE");
    const at = this.now();
    const outcome =
      request.action === "pause"
        ? await this.pauseRecord(records, record, at)
        : request.action === "resume" && !record.paused
          ? null
          : await this.deliverRecord(records, record, request, at);
    this.rememberAction(request.actionId, {
      action: request.action,
      handoffId: request.handoffId,
      outcome,
    });
    return {
      type: "handoffs",
      items: await this.buildItems(records, request.projectId),
      outcome,
      handoffId: request.handoffId,
    };
  }

  private async pauseRecord(
    records: HandoffLedgerRecord[],
    record: HandoffLedgerRecord,
    at: number,
  ): Promise<BotHandoffRecoveryOutcome> {
    if (record.outcome === "answered") throw new BotHandoffRecoveryError("DONE");
    if (record.paused) return "paused";
    const runToken = record.targetRunToken;
    if (runToken) {
      let result: Awaited<ReturnType<BotHandoffRecoveryPorts["stopRun"]>>;
      try {
        result = await this.ports.stopRun(record.targetAgentId, runToken);
      } catch (error) {
        this.ports.log?.(
          { code: "BOT_HANDOFF_RECOVERY_STOP_FAILED", error: String(error) },
          "A handoff target run could not be stopped",
        );
        throw new BotHandoffRecoveryError("STOP_FAILED");
      }
      if (result === "refused") throw new BotHandoffRecoveryError("STOP_FAILED");
      record.targetRunToken = null;
      record.hasRun = true;
    }
    record.paused = true;
    record.revision += 1;
    record.updatedAt = at;
    await this.save(records);
    return "paused";
  }

  private async deliverRecord(
    records: HandoffLedgerRecord[],
    record: HandoffLedgerRecord,
    request: Extract<BotHandoffRecoveryRequest, { action: "retry" | "reassign" | "resume" }>,
    at: number,
  ): Promise<BotHandoffRecoveryOutcome> {
    if (record.outcome === "answered") throw new BotHandoffRecoveryError("DONE");
    const live = await this.ports
      .live(record.targetAgentId)
      .catch((): HandoffRecoveryLive => ({ state: "unknown" }));
    if ((record.hasRun || targetRunning(live)) && request.acknowledgeRan !== true)
      throw new BotHandoffRecoveryError("ACKNOWLEDGE_REQUIRED");
    const targetAgentId =
      request.action === "reassign" ? request.targetAgentId : record.targetAgentId;
    if (request.action === "reassign" && targetAgentId === record.targetAgentId)
      throw new BotHandoffRecoveryError("INVALID");
    const delivery: HandoffRecoveryDeliveryRequest = {
      action: request.action,
      handoffId: record.id,
      askerAgentId: record.askerAgentId,
      askerName: record.askerName,
      targetAgentId,
      ...(request.action === "reassign" ? { previousTargetAgentId: record.targetAgentId } : {}),
      rootAgentId: record.rootAgentId,
      depth: record.depth,
      task: record.task,
      ...(record.constraints !== undefined ? { constraints: record.constraints } : {}),
      ...(record.expectedAnswerShape !== undefined
        ? { expectedAnswerShape: record.expectedAnswerShape }
        : {}),
    };
    let runToken: string | null = null;
    try {
      const delivered = await this.ports.deliver(delivery);
      runToken = delivered && typeof delivered === "object" ? (delivered.runToken ?? null) : null;
    } catch (error) {
      if (deliveryFailed(error))
        await this.markDeliveryFailed(records, record, request, targetAgentId, at);
      throw error;
    }
    record.targetAgentId = targetAgentId;
    record.targetName = null;
    record.targetRunToken = runToken;
    record.outcome = "open";
    record.paused = false;
    record.deliveryFailed = false;
    record.hasRun = false;
    record.lastProgress = null;
    record.finishedAt = null;
    record.attempts.push({
      at,
      kind: request.action,
      targetAgentId,
      outcome: "delivered",
      progress: null,
    });
    record.revision += 1;
    record.updatedAt = at;
    await this.save(records);
    if (request.action === "retry") return "retried";
    return request.action === "reassign" ? "reassigned" : "resumed";
  }

  private async markDeliveryFailed(
    records: HandoffLedgerRecord[],
    record: HandoffLedgerRecord,
    request: Extract<BotHandoffRecoveryRequest, { action: "retry" | "reassign" | "resume" }>,
    targetAgentId: string,
    at: number,
  ): Promise<void> {
    record.outcome = "failed";
    record.deliveryFailed = true;
    record.targetRunToken = null;
    record.hasRun = false;
    record.lastProgress = null;
    record.paused = false;
    record.finishedAt = at;
    record.attempts.push({
      at,
      kind: request.action,
      targetAgentId,
      outcome: "failed",
      progress: null,
    });
    record.revision += 1;
    record.updatedAt = at;
    await this.save(records);
  }
}
