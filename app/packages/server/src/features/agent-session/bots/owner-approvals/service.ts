import { randomUUID } from "node:crypto";
import type { BotsActionKind, BotsApprovalAnswer } from "../approval-order/action-kind.js";
import { standingAllowed } from "../approval-order/action-kind.js";
import { ambleGatesOff } from "../../../safety/amble-permissions/index.js";

/** ADR-0108. Only widening changes need an owner decision; each kind has one applier. */
export type WireOwnerApprovalKind = "resume_runtime" | "grant_computer" | "grant_space";
/**
 * COMPAT(botComputerPolicy): `computer_action` (a dry-run preview of one bot browser action) and
 * `computer_policy` (loosening a bot's computer rules) are host-internal. They are projected to the existing wire kind `grant_computer` in the owner list,
 * so no peer sees a value its enum does not know; the summary tells the owner what it is.
 */
export type InternalOwnerApprovalKind = "computer_action" | "computer_policy" | "computer_site";
export type OwnerApprovalKind = WireOwnerApprovalKind | InternalOwnerApprovalKind;

export type OwnerApprovalCode =
  | "OWNER_APPROVAL_DENIED"
  | "OWNER_APPROVAL_NOT_FOUND"
  | "OWNER_APPROVAL_EXPIRED"
  | "OWNER_APPROVAL_STALE"
  | "OWNER_APPROVAL_LIMIT"
  | "OWNER_APPROVAL_APPLY_FAILED"
  /** The audit row could not be written, so the approval was not applied (ADR-0160). */
  | "OWNER_APPROVAL_AUDIT_UNAVAILABLE";

export class OwnerApprovalError extends Error {
  constructor(readonly code: OwnerApprovalCode) {
    super(code);
    this.name = "OwnerApprovalError";
  }
}

/** Host-derived display target for a held action. Never arguments, page text or typed text. */
export interface OwnerApprovalTarget {
  host: string | null;
  detail: string;
}

export interface OwnerApprovalRecord {
  id: string;
  kind: OwnerApprovalKind;
  /** The Chords bot the change applies to; null for a Chords-wide change. */
  targetBotId: string | null;
  preparedBy: string;
  summary: string;
  /** Applier-specific data fixed at prepare time. Never sent to clients. */
  payload: Readonly<Record<string, unknown>> | null;
  /** What the preparer saw (runtime or grant revision). Approval fails if it changed. */
  stamp: string;
  createdAt: number;
  expiresAt: number;
  /** ADR-0160: the classified business kind of a held action, when the surface knows it. */
  actionKind?: BotsActionKind;
  /** ADR-0160: the answers this card may offer. Absent keeps Approve/Decline only. */
  answers?: readonly BotsApprovalAnswer[];
  /** ADR-0160: what the action would touch, for the card's second line. */
  target?: OwnerApprovalTarget;
}

export type OwnerApprovalOutcome = "pending" | "approved" | "declined" | "expired" | "stale";

export interface OwnerApprovalApplier {
  /** Current stamp for the record; a different value than at prepare time fails closed. */
  currentStamp(record: OwnerApprovalRecord): Promise<string>;
  /**
   * Apply an Owner decision once. `answer` is the Owner's chosen answer for a card that offered
   * standing answers; appliers that do not keep any ignore it. A standing answer must only be
   * written here, from an Owner-checked decision.
   */
  apply(record: OwnerApprovalRecord, answer?: BotsApprovalAnswer): Promise<void>;
  /**
   * The Owner declined. Optional: appliers that keep a related record (for example a reviewer
   * decision) note it here. A failure never changes the decline.
   */
  declined?(record: OwnerApprovalRecord): Promise<void>;
}

export interface OwnerApprovalPorts {
  appliers: Record<WireOwnerApprovalKind, OwnerApprovalApplier> &
    Partial<Record<InternalOwnerApprovalKind, OwnerApprovalApplier>>;
  /**
   * Host-determined audit row. A failed write must not hide the decision. For an approval the
   * write happens before the applier runs, and a failure denies the action (ADR-0160).
   */
  audit?(event: {
    kind: OwnerApprovalKind;
    outcome: "prepared" | OwnerApprovalOutcome;
    targetBotId: string | null;
    preparedBy: string;
    actionKind?: BotsActionKind;
    answer?: BotsApprovalAnswer;
  }): Promise<void> | void;
  now?(): number;
  newId?(): string;
}

export const OWNER_APPROVAL_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING = 32;
const MAX_SETTLED = 64;

interface Settled {
  id: string;
  preparedBy: string;
  outcome: Exclude<OwnerApprovalOutcome, "pending">;
}

/**
 * Pending approvals live in memory. A restart drops them, which fails closed: the preparing
 * agent sees `not_found` and prepares again.
 */
export class OwnerApprovalService {
  private readonly pending = new Map<string, OwnerApprovalRecord>();
  private readonly settled: Settled[] = [];

  /** Payment cards Amble permissions off left to the owner. */
  private readonly keptPayments = new Set<string>();

  constructor(private readonly ports: OwnerApprovalPorts) {}

  private now() {
    return this.ports.now?.() ?? Date.now();
  }

  private async note(
    record: Pick<OwnerApprovalRecord, "kind" | "targetBotId" | "preparedBy"> & {
      actionKind?: BotsActionKind;
    },
    outcome: "prepared" | OwnerApprovalOutcome,
    answer?: BotsApprovalAnswer,
  ) {
    await this.ports.audit?.({
      kind: record.kind,
      outcome,
      targetBotId: record.targetBotId,
      preparedBy: record.preparedBy,
      ...(record.actionKind ? { actionKind: record.actionKind } : {}),
      ...(answer ? { answer } : {}),
    });
  }

  private settle(record: OwnerApprovalRecord, outcome: Settled["outcome"]) {
    this.pending.delete(record.id);
    this.keptPayments.delete(record.id);
    this.settled.push({ id: record.id, preparedBy: record.preparedBy, outcome });
    if (this.settled.length > MAX_SETTLED) this.settled.shift();
  }

  private async sweep() {
    const now = this.now();
    for (const record of this.pending.values()) {
      if (record.expiresAt > now) continue;
      this.settle(record, "expired");
      await this.note(record, "expired").catch(() => undefined);
    }
  }

  /**
   * True while a payment card Amble permissions off left to the owner waits: no agent may click in
   * Amble meanwhile, to answer it. With them on, nothing here counts.
   */
  hasPendingPayment(): boolean {
    const now = this.now();
    return [...this.pending.values()].some(
      (record) => this.keptPayments.has(record.id) && record.expiresAt > now,
    );
  }

  /** Stage a change. Re-preparing the same change returns the existing request. */
  async prepare(input: {
    kind: OwnerApprovalKind;
    targetBotId: string | null;
    preparedBy: string;
    summary: string;
    stamp: string;
    payload?: Readonly<Record<string, unknown>>;
    actionKind?: BotsActionKind;
    answers?: readonly BotsApprovalAnswer[];
    target?: OwnerApprovalTarget;
  }): Promise<OwnerApprovalRecord> {
    await this.sweep();
    for (const existing of this.pending.values()) {
      if (
        existing.kind === input.kind &&
        existing.targetBotId === input.targetBotId &&
        existing.preparedBy === input.preparedBy &&
        existing.stamp === input.stamp &&
        existing.actionKind === input.actionKind &&
        JSON.stringify(existing.payload) === JSON.stringify(input.payload ?? null) &&
        JSON.stringify(existing.answers) === JSON.stringify(input.answers)
      ) {
        return existing;
      }
    }
    if (this.pending.size >= MAX_PENDING) throw new OwnerApprovalError("OWNER_APPROVAL_LIMIT");
    const createdAt = this.now();
    const record: OwnerApprovalRecord = {
      id: this.ports.newId?.() ?? randomUUID(),
      kind: input.kind,
      targetBotId: input.targetBotId,
      preparedBy: input.preparedBy,
      summary: input.summary.slice(0, 300),
      payload: input.payload ?? null,
      stamp: input.stamp,
      createdAt,
      expiresAt: createdAt + OWNER_APPROVAL_TTL_MS,
      ...(input.actionKind ? { actionKind: input.actionKind } : {}),
      ...(input.answers ? { answers: [...input.answers] } : {}),
      ...(input.target ? { target: input.target } : {}),
    };
    this.pending.set(record.id, record);
    // Preparing is not a decision: a failed audit row never blocks the card.
    await this.note(record, "prepared").catch(() => undefined);
    // Amble permissions off: the change is applied at once, except a payment, which stays the
    // owner's to approve. A failure leaves its outcome to read.
    if (await ambleGatesOff(input.preparedBy)) {
      if (record.actionKind === "pay") this.keptPayments.add(record.id);
      else await this.decide(record.id, "approve").catch(() => undefined);
    }
    return record;
  }

  /** The preparing agent may read only its own request. */
  async statusFor(
    id: string,
    callerAgentId: string,
  ): Promise<{ outcome: OwnerApprovalOutcome; record?: OwnerApprovalRecord }> {
    await this.sweep();
    const record = this.pending.get(id);
    if (record) {
      if (record.preparedBy !== callerAgentId)
        throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
      return { outcome: "pending", record };
    }
    const done = this.settled.find((row) => row.id === id);
    if (!done) throw new OwnerApprovalError("OWNER_APPROVAL_NOT_FOUND");
    if (done.preparedBy !== callerAgentId) throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
    return { outcome: done.outcome };
  }

  /** Owner view. The caller must already be a verified owner session. */
  async listPending(): Promise<OwnerApprovalRecord[]> {
    await this.sweep();
    return [...this.pending.values()].sort((a, b) => a.createdAt - b.createdAt);
  }

  /**
   * Apply or decline once. Callers must be a verified owner session, never an agent.
   *
   * `answer` is the Owner's chosen card answer. A standing answer is accepted only when the record
   * offered it and the kind may have one; this is also where a hand-built request is refused.
   */
  async decide(
    id: string,
    decision: "approve" | "decline",
    answer?: BotsApprovalAnswer,
  ): Promise<OwnerApprovalOutcome> {
    await this.sweep();
    const record = this.pending.get(id);
    if (!record) {
      const done = this.settled.find((row) => row.id === id);
      if (done?.outcome === "expired") throw new OwnerApprovalError("OWNER_APPROVAL_EXPIRED");
      throw new OwnerApprovalError("OWNER_APPROVAL_NOT_FOUND");
    }
    if (decision === "decline") {
      // Denying never needs an answer; a standing answer cannot be combined with a denial.
      if (answer) throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
      // A related record may be noted, but a failure never changes the decline.
      try {
        await this.ports.appliers[record.kind]?.declined?.(record);
      } catch {
        // The decline stands.
      }
      this.settle(record, "declined");
      await this.note(record, "declined").catch(() => undefined);
      return "declined";
    }
    if (answer) {
      if (!record.answers?.includes(answer)) throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
      if (answer !== "once" && (!record.actionKind || !standingAllowed(record.actionKind)))
        throw new OwnerApprovalError("OWNER_APPROVAL_DENIED");
    }
    const applier = this.ports.appliers[record.kind];
    if (!applier) {
      this.settle(record, "stale");
      await this.note(record, "stale").catch(() => undefined);
      throw new OwnerApprovalError("OWNER_APPROVAL_STALE");
    }
    // The decision row is written before the applier runs; an unavailable audit store denies it.
    try {
      await this.note(record, "approved", answer);
    } catch {
      throw new OwnerApprovalError("OWNER_APPROVAL_AUDIT_UNAVAILABLE");
    }
    // Take the record out before awaiting, so a double click cannot apply it twice.
    this.pending.delete(record.id);
    let current: string;
    try {
      current = await applier.currentStamp(record);
    } catch {
      this.settle(record, "stale");
      await this.note(record, "stale").catch(() => undefined);
      throw new OwnerApprovalError("OWNER_APPROVAL_STALE");
    }
    if (current !== record.stamp) {
      this.settle(record, "stale");
      await this.note(record, "stale").catch(() => undefined);
      throw new OwnerApprovalError("OWNER_APPROVAL_STALE");
    }
    try {
      await applier.apply(record, answer);
    } catch {
      this.settle(record, "stale");
      await this.note(record, "stale").catch(() => undefined);
      throw new OwnerApprovalError("OWNER_APPROVAL_APPLY_FAILED");
    }
    this.settle(record, "approved");
    return "approved";
  }
}
