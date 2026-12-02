import { createHash } from "node:crypto";
import {
  ManagerPeerErrorCodeSchema,
  type ManagerPeerBinding,
  type ManagerPeerErrorCode,
} from "@getpaseo/protocol/manager-peer";
import {
  ManagerPeerManagementResultSchema,
  type ManagerEnrollmentProof,
  type ManagerEnrollmentChallenge,
  type ManagerPeerCatalogue,
  type ManagerPeerManagementInput,
  type ManagerPeerManagementResult,
  type ManagerPeerRoute,
} from "@getpaseo/protocol/manager-peer-management";

export interface ManagerPeerClient {
  managerPeer(
    input: ManagerPeerManagementInput,
    requestId: string,
  ): Promise<ManagerPeerManagementResult>;
  isReady(): boolean;
  publicPin?(): string | undefined;
  unavailableReason?(): ManagerPeerErrorCode;
  close(): Promise<void>;
}

/** Main-only endpoint. Its factory owns credentials; none enter administrative payloads. */
export interface ManagerPeerEndpoint {
  hostId: string;
  identity: string;
  pin?: string;
  route?: ManagerPeerRoute;
  isCurrent(): Promise<boolean>;
  open(signal: AbortSignal): Promise<ManagerPeerClient>;
}

export interface ManagerPeerEnrollmentPorts {
  endpoints(): Promise<ManagerPeerEndpoint[]>;
  schedule(callback: () => void, delayMs: number): () => void;
  /** `cause` is the redacted underlying error text, for diagnostics only. */
  report(code: string, cause?: string): void;
  /** Monotonic milliseconds, injectable for tests. Defaults to `performance.now()`. */
  now?(): number;
}

const PENDING_DELAY_MS = 1000;
const IDLE_DELAY_MS = 5000;
/** One local host and nothing in flight: nothing can be shared, so only watch for new peers. */
const SOLO_DELAY_MS = 15_000;
/** A cycle slower than this (or one that faulted) backs the next polls off exponentially. */
const SLOW_CYCLE_MS = 1000;
const MAX_BACKOFF_MS = 60_000;
const MAX_BACKOFF_STREAK = 6;
const CAUSE_LIMIT = 300;

type Pending = Extract<ManagerPeerManagementResult, { kind: "pending" }>;
type Target = Pending["targets"][number];
type Knowledge = Pending["knowledge"][number];
interface Connection {
  endpoint: ManagerPeerEndpoint;
  client: ManagerPeerClient;
  catalogue?: ManagerPeerCatalogue;
}
interface Recovery {
  proof: ManagerEnrollmentProof;
  requestId: string;
}

function requestIdentity(...parts: unknown[]): string {
  return `manager-main:${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`;
}

function assertChallenge(
  challenge: ManagerEnrollmentChallenge,
  pending: Pending,
  item: Target,
  target: Connection,
): void {
  const fields = [
    [challenge.targetHostId, target.endpoint.hostId],
    [challenge.targetPin, target.endpoint.pin],
    [challenge.sourceHostId, pending.sourceHostId],
    [challenge.sourcePin, pending.sourcePin],
    [challenge.sourceTaskId, item.taskId],
    [challenge.proposalDigest, item.proposalDigest],
    [challenge.targetProjectId, item.targetProjectId],
    [challenge.targetWorkspaceId, item.targetWorkspaceId],
  ];
  if (!fields.every(([actual, expected]) => actual === expected))
    throw new Error("MANAGER_PEER_SCOPE_INVALID");
}

function assertBinding(
  value: ManagerPeerBinding,
  pending: Pending,
  item: Target,
  target: Connection,
  recovery: Recovery,
): void {
  const fields = [
    [value.sourceHostId, pending.sourceHostId],
    [value.sourcePin, pending.sourcePin],
    [value.sourceTaskId, item.taskId],
    [value.sourceManagerId, item.managerId],
    [value.proposalDigest, item.proposalDigest],
    [value.targetHostId, item.targetHostId],
    [value.targetPin, target.endpoint.pin],
    [value.targetProjectId, item.targetProjectId],
    [value.targetWorkspaceId, item.targetWorkspaceId],
    [value.proposalRevision, recovery.proof.enrollment.task.approved.proposalRevision],
  ];
  if (!fields.every(([actual, expected]) => actual === expected))
    throw new Error("MANAGER_PEER_SCOPE_INVALID");
}

function assertProof(
  proof: ManagerEnrollmentProof,
  item: Target,
  pending: Pending,
  target: Connection,
): void {
  const envelope = proof.enrollment;
  const fields = [
    [envelope.sourceHostId, pending.sourceHostId],
    [envelope.sourcePin, pending.sourcePin],
    [envelope.targetHostId, target.endpoint.hostId],
    [envelope.targetPin, target.endpoint.pin],
    [envelope.targetProjectId, item.targetProjectId],
    [envelope.targetWorkspaceId, item.targetWorkspaceId],
    [envelope.task.id, item.taskId],
    [envelope.task.managerId, item.managerId],
    [envelope.task.approved.proposalDigest, item.proposalDigest],
  ];
  if (!fields.every(([actual, expected]) => actual === expected))
    throw new Error("MANAGER_PEER_SCOPE_INVALID");
}

function endpointSignature(endpoints: ManagerPeerEndpoint[]): string {
  return endpoints.map((endpoint) => `${endpoint.hostId}:${endpoint.identity}`).join("|");
}

/** Underlying error text for diagnostics. Never includes stack frames or non-Error values. */
function describeCause(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const code = (error as { code?: unknown }).code;
  const text = `${error.name}: ${error.message}${typeof code === "string" ? ` (${code})` : ""}`;
  return text.length > CAUSE_LIMIT ? `${text.slice(0, CAUSE_LIMIT)}…` : text;
}

/** Relays native administration only. Daemons retain tasks, grants, execution and scheduling. */
export class ManagerPeerEnrollment {
  private readonly connections = new Map<string, Connection>();
  private readonly recovery = new Map<string, Recovery>();
  private savedTargets?: Set<string>;
  private readonly withdrawnTargets = new Set<string>();
  private cancelTimer?: () => void;
  private running?: Promise<void>;
  private started = false;
  private disposed = false;
  private pending = false;
  private enrollmentPending = false;
  private cycleComplete = false;
  /** Endpoint identities of the last complete cycle, set only when it was solo and idle. */
  private soloSignature?: string;
  private readonly lifetime = new AbortController();
  private timerDelay?: number;
  /** Consecutive cycles that were slow or faulted; drives the poll backoff. */
  private slowStreak = 0;
  /** Faults seen by the running cycle (reported failures and an unreadable endpoint list). */
  private cycleFaults = 0;
  /** The last cycle saw one host and no pending, withdrawn or recovery work. */
  private soloShaped = false;
  /** Quit drain must read native pending state even when only one host exists. */
  private verifyPending = false;

  constructor(private readonly ports: ManagerPeerEnrollmentPorts) {}

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.arm(0);
  }

  private arm(delay: number): void {
    if (this.disposed) return;
    this.cancelTimer?.();
    this.timerDelay = delay;
    this.cancelTimer = this.ports.schedule(() => {
      this.cancelTimer = undefined;
      this.timerDelay = undefined;
      void this.tick();
    }, delay);
  }

  private now(): number {
    return this.ports.now ? this.ports.now() : performance.now();
  }

  /**
   * Poll delay once no cycle is running. After slow or faulted cycles it doubles per consecutive
   * occurrence up to a minute, so a struggling local daemon is not hammered every few seconds.
   * A one-host cycle that merely faulted keeps at least the solo cadence instead of the idle one.
   */
  private pollDelay(): number {
    const base = this.pending ? PENDING_DELAY_MS : IDLE_DELAY_MS;
    if (this.slowStreak === 0) return base;
    const floor = this.soloShaped ? SOLO_DELAY_MS : 0;
    return Math.min(MAX_BACKOFF_MS, Math.max(base * 2 ** this.slowStreak, floor));
  }

  /** Coalesces the owned timer and explicit connection-change refreshes. */
  refresh(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.running) return this.running;
    const began = this.now();
    this.cycleFaults = 0;
    const work = this.cycle()
      .catch((error: unknown) => {
        this.cycleFaults += 1;
        throw error;
      })
      .finally(() => {
        const slow = this.now() - began > SLOW_CYCLE_MS;
        this.slowStreak =
          slow || this.cycleFaults > 0 ? Math.min(this.slowStreak + 1, MAX_BACKOFF_STREAK) : 0;
        if (this.running === work) this.running = undefined;
        if (this.started && this.timerDelay !== undefined && this.timerDelay !== this.pollDelay())
          this.arm(this.pollDelay());
      });
    this.running = work;
    return work;
  }

  /** Bounded quit checkpoint; coalesces work and confirms fresh native pending state. */
  async drainForQuit(signal: AbortSignal): Promise<"settled" | "uncertain"> {
    if (signal.aborted || this.disposed) return "uncertain";
    this.verifyPending = true;
    let abort!: () => void;
    const cancelled = new Promise<"uncertain">((resolve) => {
      abort = () => resolve("uncertain");
      signal.addEventListener("abort", abort, { once: true });
    });
    const drain = async (): Promise<"settled" | "uncertain"> => {
      await this.refresh();
      if (signal.aborted || this.disposed) return "uncertain";
      // Enrollment ACK/saveLink can change the first cycle's pending inventory.
      await this.refresh();
      return !signal.aborted &&
        !this.disposed &&
        this.cycleComplete &&
        !this.enrollmentPending &&
        this.recovery.size === 0
        ? "settled"
        : "uncertain";
    };
    try {
      return await Promise.race([drain().catch(() => "uncertain" as const), cancelled]);
    } finally {
      this.verifyPending = false;
      signal.removeEventListener("abort", abort);
    }
  }

  private async tick(): Promise<void> {
    const busy = !!this.running;
    let solo = false;
    try {
      if (busy) {
        // The same owned timer retires changed channels even during a slow RPC.
        for (const connection of this.connections.values())
          await this.guard(connection).catch(() => {});
      } else if (await this.stillSolo()) solo = true;
      else void this.refresh().catch((error) => this.report(error));
    } finally {
      // A busy tick only retires changed channels, so it keeps the fast cadence unbacked-off.
      this.arm((solo && SOLO_DELAY_MS) || (busy ? PENDING_DELAY_MS : this.pollDelay()));
    }
  }

  /**
   * True when the last complete cycle had a single host and no pending, withdrawn or recovery
   * work, and the endpoint set is unchanged. Peers get no catalogue, so the catalogue fetch and
   * pending read would be unused; a new or replaced endpoint falls through to a full cycle.
   */
  private async stillSolo(): Promise<boolean> {
    if (this.soloSignature === undefined) return false;
    try {
      const endpoints = await this.ports.endpoints();
      return (
        !this.disposed &&
        endpoints.length < 2 &&
        endpointSignature(endpoints) === this.soloSignature &&
        !this.pending &&
        this.withdrawnTargets.size === 0 &&
        this.recovery.size === 0
      );
    } catch {
      return false;
    }
  }

  private report(error: unknown): void {
    if (this.disposed) return;
    const parsed = ManagerPeerErrorCodeSchema.safeParse(
      error instanceof Error ? error.message : undefined,
    );
    try {
      this.ports.report(
        parsed.success ? parsed.data : "MANAGER_PEER_UNAVAILABLE",
        describeCause(error),
      );
    } catch {
      /* Diagnostics do not change authority. */
    }
  }

  private notePending(value: boolean): void {
    this.pending ||= value;
    if (this.started && this.pending && this.timerDelay === 5000) this.arm(1000);
  }

  private async guard(connection: Connection): Promise<void> {
    let current = false;
    try {
      current = !this.disposed && (await connection.endpoint.isCurrent());
    } catch {
      /* Unreadable authority is not current. */
    }
    if (this.disposed || !connection.client.isReady() || !current) {
      const code = !current
        ? "MANAGER_PEER_REVOKED"
        : (connection.client.unavailableReason?.() ?? "MANAGER_PEER_UNAVAILABLE");
      this.connections.delete(connection.endpoint.hostId);
      await connection.client.close();
      throw new Error(code);
    }
  }

  private async call(
    connection: Connection,
    input: ManagerPeerManagementInput,
    requestId: string,
  ): Promise<ManagerPeerManagementResult> {
    await this.guard(connection);
    const result = ManagerPeerManagementResultSchema.parse(
      await connection.client.managerPeer(input, requestId),
    );
    await this.guard(connection);
    if (result.kind === "denied") {
      this.connections.delete(connection.endpoint.hostId);
      await connection.client.close();
      throw new Error(result.code);
    }
    return result;
  }

  private async connection(endpoint: ManagerPeerEndpoint): Promise<Connection> {
    const prior = this.connections.get(endpoint.hostId);
    if (prior && prior.endpoint.identity === endpoint.identity) {
      await this.guard(prior);
      return prior;
    }
    if (prior) {
      this.connections.delete(endpoint.hostId);
      await prior.client.close();
    }
    if (this.disposed || !(await endpoint.isCurrent())) throw new Error("MANAGER_PEER_REVOKED");
    const client = await endpoint.open(this.lifetime.signal);
    const connection = { endpoint, client };
    try {
      await this.guard(connection);
    } catch (error) {
      await client.close();
      throw error;
    }
    this.connections.set(endpoint.hostId, connection);
    return connection;
  }

  private async catalogue(connection: Connection): Promise<ManagerPeerCatalogue> {
    const result = await this.call(
      connection,
      { action: "catalogue" },
      requestIdentity("catalogue", connection.endpoint.hostId),
    );
    if (
      result.kind !== "catalogue" ||
      result.catalogue.hostId !== connection.endpoint.hostId ||
      (connection.client.publicPin?.() !== undefined &&
        result.catalogue.publicPin !== connection.client.publicPin?.()) ||
      (connection.endpoint.pin !== undefined &&
        result.catalogue.publicPin !== connection.endpoint.pin)
    )
      throw new Error("MANAGER_PEER_IDENTITY_MISMATCH");
    connection.catalogue = result.catalogue;
    return result.catalogue;
  }

  private async cycle(): Promise<void> {
    this.cycleComplete = false;
    this.soloSignature = undefined;
    this.enrollmentPending = false;
    let endpoints: ManagerPeerEndpoint[];
    try {
      endpoints = await this.ports.endpoints();
    } catch (error) {
      this.soloShaped = false;
      const prior = [...this.connections.values()];
      this.connections.clear();
      await Promise.allSettled(prior.map((connection) => connection.client.close()));
      throw error;
    }
    if (this.disposed) return;
    await this.reconcile(endpoints);
    const active: Connection[] = [];
    for (const endpoint of endpoints) {
      try {
        const connection = await this.connection(endpoint);
        await this.catalogue(connection);
        active.push(connection);
      } catch (error) {
        this.cycleFaults += 1;
        this.report(error);
      }
    }
    this.pending = false;
    await this.withdraw(endpoints, active);
    this.notePending(this.withdrawnTargets.size > 0);
    let complete = active.length === endpoints.length && this.withdrawnTargets.size === 0;
    // With a single host nothing can be shared or enrolled, so the pending read could only raise the
    // poll cadence. Quit drain still reads it to confirm fresh native pending state.
    const readPending = endpoints.length >= 2 || this.verifyPending;
    for (const source of active) {
      try {
        await this.shareCatalogues(source, active);
        if (readPending) await this.pendingSource(source, active);
      } catch (error) {
        complete = false;
        this.cycleFaults += 1;
        this.report(error);
      }
    }
    this.cycleComplete = complete;
    this.soloShaped =
      endpoints.length < 2 &&
      !this.pending &&
      !this.enrollmentPending &&
      this.withdrawnTargets.size === 0 &&
      this.recovery.size === 0;
    this.soloSignature =
      complete &&
      endpoints.length < 2 &&
      !this.pending &&
      !this.enrollmentPending &&
      this.withdrawnTargets.size === 0 &&
      this.recovery.size === 0
        ? endpointSignature(endpoints)
        : undefined;
  }

  private async reconcile(endpoints: ManagerPeerEndpoint[]): Promise<void> {
    const identities = new Map(endpoints.map((endpoint) => [endpoint.hostId, endpoint.identity]));
    const savedTargets = new Set(
      endpoints.filter((endpoint) => endpoint.route).map((endpoint) => endpoint.hostId),
    );
    for (const hostId of this.savedTargets ?? [])
      if (!savedTargets.has(hostId)) this.withdrawnTargets.add(hostId);
    this.savedTargets = savedTargets;
    for (const [hostId, connection] of this.connections) {
      if (identities.get(hostId) !== connection.endpoint.identity || !connection.client.isReady()) {
        this.connections.delete(hostId);
        await connection.client.close();
      }
    }
  }

  private async withdraw(endpoints: ManagerPeerEndpoint[], active: Connection[]): Promise<void> {
    for (const hostId of this.withdrawnTargets) {
      let complete =
        active.filter((source) => source.endpoint.hostId !== hostId).length ===
        endpoints.filter((endpoint) => endpoint.hostId !== hostId).length;
      for (const source of active) {
        if (source.endpoint.hostId === hostId) continue;
        try {
          const result = await this.call(
            source,
            { action: "withdraw", targetHostId: hostId },
            requestIdentity("withdraw", source.endpoint.identity, hostId),
          );
          if (result.kind !== "saved") complete = false;
        } catch {
          complete = false;
        }
      }
      if (complete && active.length > 0) this.withdrawnTargets.delete(hostId);
    }
  }

  private async shareCatalogues(source: Connection, active: Connection[]): Promise<void> {
    for (const target of active) {
      if (source === target || !target.endpoint.route || !target.catalogue) continue;
      const catalogue = target.catalogue;
      // Refresh the host-owned catalogue lease; Main persists no discovery authority.
      const result = await this.call(
        source,
        { action: "saveCatalogue", catalogue, route: target.endpoint.route },
        requestIdentity(
          "saveCatalogue",
          source.endpoint.hostId,
          target.endpoint.identity,
          catalogue,
        ),
      );
      if (result.kind !== "saved") throw new Error("MANAGER_PEER_RESULT_INVALID");
    }
  }

  private async pendingSource(source: Connection, active: Connection[]): Promise<void> {
    const result = await this.call(
      source,
      { action: "pendingEnrollments" },
      requestIdentity("pending", source.endpoint.hostId),
    );
    if (
      result.kind !== "pending" ||
      result.sourceHostId !== source.endpoint.hostId ||
      result.sourcePin !== source.catalogue?.publicPin
    )
      throw new Error("MANAGER_PEER_IDENTITY_MISMATCH");
    this.notePending(result.targets.length > 0 || result.knowledge.length > 0);
    this.enrollmentPending ||= result.targets.length > 0;
    const keys = new Set(
      result.targets.map((item) => requestIdentity(source.endpoint.hostId, item)),
    );
    for (const [key, recovery] of this.recovery) {
      if (recovery.proof.enrollment.sourceHostId === source.endpoint.hostId && !keys.has(key))
        this.recovery.delete(key);
    }
    for (const item of result.knowledge) {
      const target = active.find(
        (candidate) => candidate.endpoint.hostId === item.targetHostId && candidate.endpoint.route,
      );
      if (target) {
        try {
          await this.knowledge(source, target, item);
        } catch (error) {
          this.report(error);
        }
      }
    }
    for (const item of result.targets) {
      const target = active.find(
        (candidate) => candidate.endpoint.hostId === item.targetHostId && candidate.endpoint.route,
      );
      if (target) {
        try {
          await this.enroll(source, target, result, item);
        } catch (error) {
          this.report(error);
        }
      }
    }
  }

  private async knowledge(source: Connection, target: Connection, item: Knowledge): Promise<void> {
    const result = await this.call(
      target,
      { action: "selectedKnowledge", sourceIds: item.sourceIds },
      requestIdentity("knowledge", source.endpoint.hostId, target.endpoint.identity, item),
    );
    if (result.kind !== "knowledge") throw new Error("MANAGER_PEER_RESULT_INVALID");
    if (
      !result.evidence.every(
        (evidence) =>
          evidence.hostId === target.endpoint.hostId && item.sourceIds.includes(evidence.sourceId),
      ) ||
      new Set(result.evidence.map((evidence) => evidence.sourceId)).size !== result.evidence.length
    )
      throw new Error("MANAGER_PEER_SCOPE_INVALID");
    await this.guard(target);
    const saved = await this.call(
      source,
      {
        action: "saveKnowledge",
        knowledgeRequestId: item.requestId,
        targetHostId: item.targetHostId,
        evidence: result.evidence,
      },
      requestIdentity("saveKnowledge", source.endpoint.identity, item, result.evidence),
    );
    if (saved.kind !== "saved") throw new Error("MANAGER_PEER_RESULT_INVALID");
  }

  private async enroll(
    source: Connection,
    target: Connection,
    pending: Pending,
    item: Target,
  ): Promise<void> {
    const startedAt = performance.now();
    const key = requestIdentity(source.endpoint.hostId, item);
    let recovery = this.recovery.get(key);
    let binding: Extract<ManagerPeerManagementResult, { kind: "binding" }> | undefined;
    if (recovery) {
      const lookup = await this.call(
        target,
        { action: "lookupEnrollment", proof: recovery.proof },
        requestIdentity("lookup", recovery.proof),
      );
      if (lookup.kind === "binding") binding = lookup;
      else if (lookup.kind === "absent") {
        this.recovery.delete(key);
        recovery = undefined;
      } else throw new Error("MANAGER_PEER_RESULT_INVALID");
    }
    if (!binding) {
      const challenge = await this.call(
        target,
        {
          action: "challenge",
          sourceHostId: pending.sourceHostId,
          sourcePin: pending.sourcePin,
          sourceTaskId: item.taskId,
          proposalDigest: item.proposalDigest,
          targetProjectId: item.targetProjectId,
          targetWorkspaceId: item.targetWorkspaceId,
        },
        requestIdentity("challenge", key),
      );
      if (challenge.kind !== "challenge") throw new Error("MANAGER_PEER_INVALID_REQUEST");
      assertChallenge(challenge.challenge, pending, item, target);
      await this.guard(target);
      const proof = await this.call(
        source,
        { action: "proveEnrollment", challenge: challenge.challenge },
        requestIdentity("proof", challenge.challenge),
      );
      if (
        proof.kind !== "proof" ||
        JSON.stringify(proof.proof.challenge) !== JSON.stringify(challenge.challenge)
      )
        throw new Error("MANAGER_PEER_IDENTITY_MISMATCH");
      assertProof(proof.proof, item, pending, target);
      recovery = { proof: proof.proof, requestId: requestIdentity("enroll", proof.proof) };
      this.recovery.set(key, recovery);
      await this.guard(source);
      if (performance.now() - startedAt >= 5000) throw new Error("MANAGER_PEER_EXPIRED");
      const enrolled = await this.call(
        target,
        { action: "enroll", proof: recovery.proof },
        recovery.requestId,
      );
      if (enrolled.kind !== "binding") throw new Error("MANAGER_PEER_RESULT_INVALID");
      binding = enrolled;
    }
    const value = binding.binding;
    if (!recovery) throw new Error("MANAGER_PEER_PROOF_INVALID");
    assertBinding(value, pending, item, target, recovery);
    await this.guard(target);
    const saved = await this.call(
      source,
      { action: "saveLink", binding: value, route: target.endpoint.route! },
      requestIdentity("saveLink", value, target.endpoint.route),
    );
    if (saved.kind !== "saved") throw new Error("MANAGER_PEER_RESULT_INVALID");
    this.recovery.delete(key);
  }

  async close(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.lifetime.abort();
    this.cancelTimer?.();
    this.cancelTimer = undefined;
    const connections = [...this.connections.values()];
    this.connections.clear();
    this.recovery.clear();
    this.withdrawnTargets.clear();
    await Promise.allSettled(connections.map((connection) => connection.client.close()));
    await this.running?.catch(() => {});
  }
}
