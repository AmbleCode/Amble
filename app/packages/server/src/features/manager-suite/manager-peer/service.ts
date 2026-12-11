import { randomBytes, randomUUID } from "node:crypto";
import {
  MANAGER_PEER_ADMISSION_BYTES,
  MANAGER_PEER_PAYLOAD_BYTES,
  MANAGER_PEER_RESULT_BYTES,
  MANAGER_PEER_ENROLLMENT_BYTES,
  MANAGER_PEER_CHALLENGE_MS,
  MANAGER_PEER_ISSUER_LEASE_MS,
  ManagerPeerChallengeRequestSchema,
  ManagerPeerEnrollmentSchema,
  ManagerPeerProofSchema,
  ManagerPeerPayloadSchema,
  ManagerPeerEvidenceSchema,
  ManagerPeerResultSchema,
  type ManagerPeerBinding,
  type ManagerPeerChallenge,
  type ManagerPeerChallengeRequest,
  type ManagerPeerEvidence,
  type ManagerPeerPayload,
  type ManagerPeerResult,
} from "@getpaseo/protocol/manager-peer";
import type {
  ManagerPeerAuthority,
  ManagerPeerGrant,
  ManagerPeerPorts,
  ManagerPeerProofPort,
  ManagerPeerCurrentAuthority,
} from "./contracts.js";
import { managerPeerDigest, managerPeerPayloadDigest } from "./digest.js";
import { ManagerPeerError } from "./errors.js";
import { ManagerPeerStore, type ManagerPeerReservation } from "./store.js";
import {
  assertManagerPeerEnrollmentScope,
  assertManagerPeerPayloadScope,
  assertManagerPeerEvidenceScope,
  parseManagerPeer,
} from "./validation.js";
import type { ManagerPeerReviewDispatch } from "../manager-peer-evidence/index.js";
import type { ManagerPeerExecutionControlPacket } from "../manager-peer-execution/index.js";
import type { ManagerPeerExecutionRef } from "@getpaseo/protocol/manager-peer-execution-ref";
import type { ManagerPeerCurrentExecution } from "../manager-peer-execution/index.js";

declare const admitted: unique symbol;
/** Native opaque handle; callers cannot construct an admission from wire values. */
export interface ManagerPeerAdmission {
  readonly [admitted]: true;
}
interface AdmissionRecord {
  socket: object;
  challenge: ManagerPeerChallenge;
  order: number;
}
interface Lease {
  socket: object;
  binding: ManagerPeerBinding;
  expiresAt: number;
  issuedAt: number;
  grant: ManagerPeerGrant;
  assertTarget(): void;
  assertSource(): void;
  timer: ReturnType<typeof setTimeout>;
  execution?: ManagerPeerExecutionRef;
  observation: AdmissionRecord;
}
interface OperationCapture {
  reviewPacket?: ManagerPeerReviewDispatch;
  executionPacket?: ManagerPeerExecutionControlPacket;
  execution?: ManagerPeerExecutionRef;
}
type ExecutionControl = Extract<
  ManagerPeerPayload,
  {
    operation:
      | "applyExecutionPlan"
      | "acceptSubgraph"
      | "resumeSubgraph"
      | "acceptReview"
      | "resumeReview";
  }
>;
function isExecutionControl(
  payload: ManagerPeerPayload,
): payload is ExecutionControl & { execution: ManagerPeerExecutionRef } {
  return (
    !!payload.execution &&
    [
      "applyExecutionPlan",
      "acceptSubgraph",
      "resumeSubgraph",
      "acceptReview",
      "resumeReview",
    ].includes(payload.operation)
  );
}
function isMutation(payload: ManagerPeerPayload): boolean {
  return [
    "acceptSubgraph",
    "resumeSubgraph",
    "acceptReview",
    "resumeReview",
    "associateExecution",
    "applyExecutionPlan",
    "retireDelegation",
    "cancel",
  ].includes(payload.operation);
}
/**
 * Finished, digest-bound content. The five-second issuer lease is dispatch liveness: it gates
 * new work, mutation and reads of live state. A chunk of an already-finished deliverable is
 * bound by its recorded revision and digest, which the evidence fences recheck, so it needs a
 * current grant and target principal but not a live lease.
 */
function isFinishedContentRead(payload: ManagerPeerPayload): boolean {
  return payload.operation === "outputBytes";
}
function assertChallengePayload(
  payload: ManagerPeerPayload,
  challenge: ManagerPeerChallenge,
): void {
  if (
    payload.operation !== challenge.operation ||
    managerPeerPayloadDigest(payload) !== challenge.payloadDigest ||
    (payload.execution &&
      managerPeerDigest(payload.execution) !== managerPeerDigest(challenge.execution ?? null)) ||
    (!payload.execution && challenge.execution && challenge.execution.generation !== 0)
  )
    throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
}

export class ManagerPeerService<TrustedContext = unknown> {
  private readonly challenges = new Map<object, ManagerPeerChallenge>();
  private readonly admissions = new WeakMap<ManagerPeerAdmission, AdmissionRecord>();
  private readonly disconnected = new WeakSet<object>();
  private authenticated = new WeakMap<object, Map<string, AdmissionRecord>>();
  private readonly latestAuthenticated = new Map<string, AdmissionRecord>();
  private readonly sourceFrontiers = new Map<string, ManagerPeerExecutionRef>();
  private readonly leases = new Map<string, Lease>();
  private observationOrder = 0;
  private closed = false;

  constructor(
    private readonly input: {
      store: ManagerPeerStore;
      proof: ManagerPeerProofPort;
      ports: ManagerPeerPorts<TrustedContext>;
      hostId: string;
      publicPin: string;
      now?: () => number;
    },
  ) {}

  private now(): number {
    return (this.input.now ?? Date.now)();
  }

  private assertOpen(socket?: object): void {
    if (this.closed) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    if (socket && this.disconnected.has(socket)) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
  }

  private currentGrant(binding: ManagerPeerBinding): ManagerPeerGrant {
    this.assertOpen();
    const grant = this.input.store.get(binding.grantId);
    if (
      !grant ||
      grant.state !== "active" ||
      managerPeerDigest(grant.binding) !== managerPeerDigest(binding)
    )
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    if (binding.targetHostId !== this.input.hostId || binding.targetPin !== this.input.publicPin)
      throw new ManagerPeerError("MANAGER_PEER_ACCESS_DENIED");
    return grant;
  }

  async enroll(value: unknown, context: TrustedContext): Promise<ManagerPeerBinding> {
    this.assertOpen();
    const enrollment = parseManagerPeer(
      ManagerPeerEnrollmentSchema,
      value,
      MANAGER_PEER_ENROLLMENT_BYTES,
    );
    if (
      enrollment.targetHostId !== this.input.hostId ||
      enrollment.targetPin !== this.input.publicPin
    )
      throw new ManagerPeerError("MANAGER_PEER_ACCESS_DENIED");
    assertManagerPeerEnrollmentScope(enrollment);
    const receipt = await this.input.ports.verifyEnrollment(enrollment, context);
    this.assertOpen();
    if (typeof receipt.assertCurrent !== "function")
      throw new ManagerPeerError("MANAGER_PEER_APPROVAL_REQUIRED");
    receipt.assertCurrent();
    const grant = this.input.store.enroll(enrollment, {
      sourceIssuer: receipt.sourceIssuer,
      targetPrincipal: receipt.targetPrincipal,
    });
    receipt.assertCurrent();
    this.currentGrant(grant.binding);
    return structuredClone(grant.binding);
  }

  issueChallenge(socket: object, value: unknown): ManagerPeerChallenge {
    this.assertOpen(socket);
    const request = parseManagerPeer(
      ManagerPeerChallengeRequestSchema,
      value,
      MANAGER_PEER_ADMISSION_BYTES,
    );
    this.currentGrant(request.binding);
    for (const [candidate, challenge] of this.challenges)
      if (this.now() >= challenge.expiresAt) this.challenges.delete(candidate);
    if (!this.challenges.has(socket) && this.challenges.size >= 256)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const issuedAt = this.now();
    const challenge: ManagerPeerChallenge = {
      ...request,
      challengeId: randomUUID(),
      nonce: randomBytes(32).toString("base64"),
      issuedAt,
      expiresAt: issuedAt + MANAGER_PEER_CHALLENGE_MS,
    };
    this.challenges.set(socket, challenge);
    return structuredClone(challenge);
  }

  async admit(socket: object, value: unknown): Promise<ManagerPeerAdmission> {
    this.assertOpen(socket);
    const challenge = this.challenges.get(socket);
    this.challenges.delete(socket); // Consume before validation, key derivation, authority reads or operations.
    if (!challenge) throw new ManagerPeerError("MANAGER_PEER_REPLAY");
    const proof = parseManagerPeer(ManagerPeerProofSchema, value, MANAGER_PEER_ADMISSION_BYTES);
    this.assertChallengeCurrent(socket, challenge);
    if (!(await this.input.proof.verify(challenge, proof)))
      throw new ManagerPeerError("MANAGER_PEER_PROOF_INVALID");
    this.assertChallengeCurrent(socket, challenge);
    const handle = Object.freeze({}) as ManagerPeerAdmission;
    const record = { socket, challenge, order: ++this.observationOrder };
    this.admissions.set(handle, record);
    let grants = this.authenticated.get(socket);
    if (!grants) {
      grants = new Map();
      this.authenticated.set(socket, grants);
    }
    grants.set(challenge.binding.grantId, record);
    this.latestAuthenticated.set(challenge.binding.grantId, record);
    return handle;
  }

  private assertChallengeCurrent(socket: object, challenge: ManagerPeerChallenge): void {
    this.assertOpen(socket);
    if (this.now() < challenge.issuedAt || this.now() >= challenge.expiresAt)
      throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    this.currentGrant(challenge.binding);
  }

  private clearLease(grantId: string, suspend: boolean, expected?: Lease): void {
    const lease = this.leases.get(grantId);
    if (!lease || (expected && lease !== expected)) return;
    clearTimeout(lease.timer);
    this.leases.delete(grantId);
    if (suspend) {
      this.input.ports.suspended?.(lease.grant);
    }
  }

  getVerifiedChallenge(socket: object, grantId: string): ManagerPeerChallenge | undefined {
    const record = this.authenticated.get(socket)?.get(grantId);
    if (!record) return undefined;
    this.assertChallengeCurrent(socket, record.challenge);
    return structuredClone(record.challenge);
  }

  async refreshIssuerLease(grantId: string): Promise<void> {
    this.assertOpen();
    const observation = this.latestAuthenticated.get(grantId);
    if (!observation) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    await this.renewFromAdmission(observation);
  }

  private assertPendingObservation(observation: AdmissionRecord): ManagerPeerExecutionRef {
    const { socket, challenge } = observation;
    this.assertChallengeCurrent(socket, challenge);
    if (this.authenticated.get(socket)?.get(challenge.binding.grantId) !== observation)
      throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    const execution = challenge.execution;
    if (!execution) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const frontier = this.sourceFrontiers.get(challenge.binding.grantId);
    if (
      frontier &&
      (execution.generation < frontier.generation ||
        (execution.generation === frontier.generation &&
          managerPeerDigest(execution) !== managerPeerDigest(frontier)))
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    return execution;
  }

  /**
   * Admission for a read of finished, digest-bound content. It re-proves the target principal
   * and the verified source execution frontier but neither installs nor requires an issuer
   * lease, so a slow native read cannot make an already-finished output unreadable.
   */
  private async admitFinishedRead(
    admission: AdmissionRecord,
    grant: ManagerPeerGrant,
  ): Promise<ManagerPeerCurrentAuthority> {
    const { socket, challenge } = admission;
    const grantId = challenge.binding.grantId;
    const execution = challenge.execution;
    if (!execution) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const assertFrontier = () => {
      const frontier = this.sourceFrontiers.get(grantId);
      if (
        frontier &&
        (execution.generation < frontier.generation ||
          (execution.generation === frontier.generation &&
            managerPeerDigest(execution) !== managerPeerDigest(frontier)))
      )
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    };
    assertFrontier();
    const target = await this.input.ports.currentTarget(grant);
    this.assertOpen(socket);
    this.currentGrant(challenge.binding);
    assertFrontier();
    target.assertCurrent();
    return target;
  }

  /** Grant-level currency without the issuer lease; only for reads of finished, digest-bound content. */
  assertFinishedReadCurrent(grantId: string): void {
    this.assertOpen();
    const grant = this.input.store.get(grantId);
    if (!grant) throw new ManagerPeerError("MANAGER_PEER_REVOKED");
    this.currentGrant(grant.binding);
  }

  private async renewFromAdmission(observation: AdmissionRecord): Promise<void> {
    const { socket, challenge } = observation;
    const grantId = challenge.binding.grantId;
    const startedAt = this.now();
    try {
      this.assertPendingObservation(observation);
      const grant = this.currentGrant(challenge.binding);
      const target = await this.input.ports.currentTarget(grant);
      this.assertPendingObservation(observation);
      const source = await this.input.ports.currentSource(grant, socket, {
        challenge: structuredClone(challenge),
        // Installed leases retain this bounded proof guard. Latest-record ownership
        // is checked around the pending native reads, not by a validated lease.
        assertCurrent: () => this.assertChallengeCurrent(socket, challenge),
      });
      this.assertPendingObservation(observation);
      target.assertCurrent();
      source.assertCurrent();
      const execution = this.assertPendingObservation(observation);
      // Network/check time consumes the lease; it cannot extend a stale source observation.
      if (this.now() < startedAt || this.now() >= startedAt + MANAGER_PEER_ISSUER_LEASE_MS)
        throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      const expiresAt = Math.min(startedAt + MANAGER_PEER_ISSUER_LEASE_MS, challenge.expiresAt);
      if (this.now() >= expiresAt) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      this.sourceFrontiers.set(grantId, structuredClone(execution));
      this.installLease(grant, observation, startedAt, expiresAt, target, source);
    } catch (error) {
      // A rejected observation does not revoke another independently valid lease.
      // Its current original proof/native guards still expire or revoke it normally.
      try {
        this.assertContinuationCurrent(grantId);
      } catch {
        // The captured installed lease owns any cleanup performed by that check.
      }
      throw error;
    }
  }

  private installLease(
    grant: ManagerPeerGrant,
    observation: AdmissionRecord,
    issuedAt: number,
    expiresAt: number,
    target: ManagerPeerCurrentAuthority,
    source: ManagerPeerCurrentAuthority,
  ): void {
    const grantId = grant.binding.grantId;
    const execution = observation.challenge.execution!;
    const previous = this.leases.get(grantId);
    if (
      previous &&
      managerPeerDigest(previous.execution) === managerPeerDigest(execution) &&
      (previous.observation.order > observation.order || previous.expiresAt > expiresAt)
    ) {
      this.assertContinuationCurrent(grantId);
      return; // Retain the whole newer valid observation, without changing its deadline.
    }
    this.clearLease(grantId, false, previous);
    const lease: Lease = {
      socket: observation.socket,
      binding: grant.binding,
      expiresAt,
      issuedAt,
      grant,
      assertTarget: target.assertCurrent.bind(target),
      assertSource: source.assertCurrent.bind(source),
      timer: setTimeout(
        () => this.clearLease(grantId, true, lease),
        Math.max(1, expiresAt - this.now()),
      ),
      execution: structuredClone(execution),
      observation,
    };
    lease.timer.unref();
    this.leases.set(grantId, lease);
  }

  assertContinuationCurrent(grantId: string): void {
    const lease = this.leases.get(grantId);
    if (!lease) throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
    try {
      this.assertOpen(lease.socket);
      this.currentGrant(lease.binding);
      if (this.now() < lease.issuedAt || this.now() >= lease.expiresAt)
        throw new ManagerPeerError("MANAGER_PEER_EXPIRED");
      lease.assertTarget();
      lease.assertSource();
    } catch (error) {
      this.clearLease(grantId, true, lease);
      throw error;
    }
  }

  /** A fresh native-key-verified source observation; lookup never creates a target task. */
  getCurrentExecutionObservation(grantId: string): ManagerPeerCurrentExecution {
    this.assertContinuationCurrent(grantId);
    const lease = this.leases.get(grantId)!;
    if (!lease.execution) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    const execution = structuredClone(lease.execution);
    return {
      execution,
      assertCurrent: () => {
        this.assertContinuationCurrent(grantId);
        if (
          managerPeerDigest(this.leases.get(grantId)?.execution ?? null) !==
          managerPeerDigest(execution)
        )
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      },
    };
  }

  async execute(
    handle: ManagerPeerAdmission,
    value: unknown,
    privatePacket?: unknown,
  ): Promise<ManagerPeerResult> {
    const admission = this.admissions.get(handle);
    this.admissions.delete(handle);
    if (!admission) throw new ManagerPeerError("MANAGER_PEER_REPLAY");
    const { socket, challenge } = admission;
    this.assertChallengeCurrent(socket, challenge);
    const payload = parseManagerPeer(ManagerPeerPayloadSchema, value, MANAGER_PEER_PAYLOAD_BYTES);
    assertChallengePayload(payload, challenge);
    const grant = this.currentGrant(challenge.binding);
    assertManagerPeerPayloadScope(grant, payload);
    const mutation = isMutation(payload);
    this.assertAdapters(payload, mutation);
    const finishedTarget = isFinishedContentRead(payload)
      ? await this.admitFinishedRead(admission, grant)
      : undefined;
    if (!finishedTarget) {
      await this.renewFromAdmission(admission);
      this.assertChallengeCurrent(socket, challenge);
      this.assertContinuationCurrent(grant.binding.grantId);
    }
    const capture = await this.parseCapture(grant, payload, privatePacket, challenge.execution);
    if (!finishedTarget) this.assertChallengeCurrent(socket, challenge);
    const { reservation, created } = this.input.store.reserve(
      grant.binding,
      challenge.requestId,
      challenge.operation,
      challenge.payloadDigest,
    );
    const sourceAuthority = await this.currentAuthority(
      grant,
      payload,
      socket,
      challenge,
      reservation,
      finishedTarget,
    );
    const authority = await this.capturedAuthority(grant, capture, sourceAuthority);
    if (mutation && !created) {
      authority.assertCurrent();
      if (reservation.result) {
        if (
          managerPeerDigest(reservation.result.execution ?? null) !==
          managerPeerDigest(capture.execution ?? null)
        )
          throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
        if (reservation.result.evidence)
          await this.assertResultCurrent(
            grant,
            payload,
            reservation.result.evidence,
            authority,
            capture,
          );
        return structuredClone(reservation.result);
      }
      return this.reconcile(grant, payload, authority, reservation, capture);
    }
    return this.perform(grant, payload, authority, reservation, capture);
  }

  private async parseCapture(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    privatePacket: unknown,
    execution?: ManagerPeerExecutionRef,
  ): Promise<OperationCapture> {
    if (isExecutionControl(payload)) {
      const validators = await import("../manager-peer-execution/index.js");
      let executionPacket: ManagerPeerExecutionControlPacket;
      if (payload.operation === "applyExecutionPlan")
        executionPacket = validators.validateManagerPeerExecutionPlan(
          privatePacket,
          grant,
          payload,
        );
      else if (payload.operation === "acceptReview" || payload.operation === "resumeReview")
        executionPacket = validators.validateManagerPeerExecutionReviewDispatch(
          privatePacket,
          grant,
          payload,
        );
      else
        executionPacket = validators.validateManagerPeerExecutionDispatch(
          privatePacket,
          grant,
          payload,
        );
      return { executionPacket, execution };
    }
    if (payload.operation === "acceptReview" || payload.operation === "resumeReview") {
      const { validateManagerPeerReviewDispatch } =
        await import("../manager-peer-evidence/index.js");
      return {
        reviewPacket: validateManagerPeerReviewDispatch(privatePacket, grant, payload),
        execution,
      };
    }
    if (privatePacket !== undefined) throw new ManagerPeerError("MANAGER_PEER_INVALID_REQUEST");
    return { execution };
  }

  private async currentAuthority(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    socket: object,
    challenge: ManagerPeerChallenge,
    reservation: ManagerPeerReservation,
    finishedTarget?: ManagerPeerCurrentAuthority,
  ): Promise<ManagerPeerAuthority> {
    if (finishedTarget) {
      const execution = challenge.execution;
      if (!execution || (!payload.execution && execution.generation !== 0))
        throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
      return {
        grant,
        reservationId: reservation.id,
        requestId: challenge.requestId,
        finishedRead: true,
        assertCurrent: () => {
          this.assertOpen(socket);
          this.assertFinishedReadCurrent(grant.binding.grantId);
          finishedTarget.assertCurrent();
        },
      };
    }
    const baseAuthority: ManagerPeerAuthority = {
      grant,
      reservationId: reservation.id,
      requestId: challenge.requestId,
      assertCurrent: () => {
        this.assertOpen(socket);
        this.assertContinuationCurrent(grant.binding.grantId);
      },
    };
    const nativeExecution = await this.input.ports.currentExecution!(grant, baseAuthority);
    baseAuthority.assertCurrent();
    nativeExecution.assertCurrent();
    if (
      !challenge.execution ||
      managerPeerDigest(nativeExecution.execution) !== managerPeerDigest(challenge.execution) ||
      (!payload.execution && nativeExecution.execution.generation !== 0) ||
      (payload.execution &&
        managerPeerDigest(payload.execution) !== managerPeerDigest(nativeExecution.execution))
    )
      throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
    return {
      ...baseAuthority,
      assertCurrent: () => {
        baseAuthority.assertCurrent();
        nativeExecution.assertCurrent();
        baseAuthority.assertCurrent();
      },
    };
  }

  private async capturedAuthority(
    grant: ManagerPeerGrant,
    capture: OperationCapture,
    sourceAuthority: ManagerPeerAuthority,
  ): Promise<ManagerPeerAuthority> {
    let authority = sourceAuthority;
    const { executionPacket, reviewPacket } = capture;
    if (executionPacket) {
      const previousAuthority = authority;
      const native = await this.input.ports.validateExecution!(
        grant,
        executionPacket,
        previousAuthority,
      );
      previousAuthority.assertCurrent();
      native.assertCurrent();
      authority = {
        ...previousAuthority,
        assertCurrent: () => {
          previousAuthority.assertCurrent();
          native.assertCurrent();
        },
      };
      this.input.ports.assertExecutionCurrent!(grant, executionPacket, authority);
    }
    if (reviewPacket) this.input.ports.assertReviewCurrent!(grant, reviewPacket, authority);
    authority.assertCurrent();
    return authority;
  }

  private uncertain(
    grant: ManagerPeerGrant,
    reservation: ManagerPeerReservation,
    execution?: ManagerPeerExecutionRef,
  ): ManagerPeerResult {
    return {
      version: 1,
      grantId: grant.binding.grantId,
      generation: grant.binding.generation,
      targetTaskId: grant.binding.targetTaskId,
      requestId: reservation.requestId,
      operation: reservation.operation,
      reservationId: reservation.id,
      state: "uncertain",
      ...(execution ? { execution } : {}),
    };
  }

  private assertAdapters(payload: ManagerPeerPayload, mutation: boolean): void {
    // A genuine native Source terminal owner is required before retirement can be admitted.
    if (payload.operation === "retireDelegation" || !this.input.ports.currentExecution)
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    if (isExecutionControl(payload)) {
      if (
        !this.input.ports.executeExecution ||
        !this.input.ports.validateExecution ||
        !this.input.ports.assertExecutionCurrent
      )
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    } else if (payload.operation === "acceptReview" || payload.operation === "resumeReview") {
      if (!this.input.ports.executeReview || !this.input.ports.assertReviewCurrent)
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    } else if (mutation) {
      if (!this.input.ports.execute) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
      if (payload.operation === "associateExecution" && !this.input.ports.assertEvidenceCurrent)
        throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    } else if (
      payload.operation !== "issuerLease" &&
      (!this.input.ports.readEvidence || !this.input.ports.assertEvidenceCurrent)
    )
      throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
  }

  private async reconcile(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    authority: ManagerPeerAuthority,
    reservation: ManagerPeerReservation,
    capture: OperationCapture = {},
  ): Promise<ManagerPeerResult> {
    if (!this.input.ports.reconcile) return this.uncertain(grant, reservation, capture.execution);
    const raw = await this.input.ports.reconcile(grant, payload, authority);
    authority.assertCurrent();
    if (capture.reviewPacket)
      this.input.ports.assertReviewCurrent!(grant, capture.reviewPacket, authority);
    if (capture.executionPacket)
      this.input.ports.assertExecutionCurrent!(grant, capture.executionPacket, authority);
    if (!raw) return this.uncertain(grant, reservation, capture.execution);
    const evidence = parseManagerPeer(ManagerPeerEvidenceSchema, raw, MANAGER_PEER_RESULT_BYTES);
    assertManagerPeerEvidenceScope(grant, payload, evidence);
    const result = ManagerPeerResultSchema.parse({
      ...this.uncertain(grant, reservation),
      state: "completed",
      evidence,
      ...(capture.execution ? { execution: capture.execution } : {}),
    });
    await this.assertResultCurrent(grant, payload, evidence, authority, capture);
    this.input.store.finish(reservation, result);
    await this.assertResultCurrent(grant, payload, evidence, authority, capture);
    return structuredClone(result);
  }

  private async perform(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    authority: ManagerPeerAuthority,
    reservation: ManagerPeerReservation,
    capture: OperationCapture = {},
  ): Promise<ManagerPeerResult> {
    try {
      authority.assertCurrent();
      let raw;
      if (
        capture.executionPacket &&
        (payload.operation === "applyExecutionPlan" ||
          payload.operation === "acceptSubgraph" ||
          payload.operation === "resumeSubgraph" ||
          payload.operation === "acceptReview" ||
          payload.operation === "resumeReview")
      )
        raw = await this.input.ports.executeExecution!(
          grant,
          capture.executionPacket,
          authority,
          payload,
        );
      else if (payload.operation === "issuerLease")
        raw = { kind: "issuerLease", expiresAt: this.leases.get(grant.binding.grantId)?.expiresAt };
      else if (payload.operation === "acceptReview" || payload.operation === "resumeReview")
        raw = await this.input.ports.executeReview!(
          grant,
          capture.reviewPacket!,
          authority,
          payload,
        );
      else if (
        payload.operation === "acceptSubgraph" ||
        payload.operation === "resumeSubgraph" ||
        payload.operation === "associateExecution" ||
        payload.operation === "cancel"
      )
        raw = await this.input.ports.execute!(grant, payload, authority);
      else raw = await this.input.ports.readEvidence!(grant, payload, authority);
      const evidence = parseManagerPeer(ManagerPeerEvidenceSchema, raw, MANAGER_PEER_RESULT_BYTES);
      assertManagerPeerEvidenceScope(grant, payload, evidence);
      const result = ManagerPeerResultSchema.parse({
        ...this.uncertain(grant, reservation),
        state: "completed",
        evidence,
        ...(capture.execution ? { execution: capture.execution } : {}),
      });
      // Last await has finished; current evidence and authority precede persistence and delivery.
      await this.assertResultCurrent(grant, payload, evidence, authority, capture);
      this.input.store.finish(reservation, result);
      await this.assertResultCurrent(grant, payload, evidence, authority, capture);
      return structuredClone(result);
    } catch (error) {
      this.input.store.finish(reservation);
      if (error instanceof ManagerPeerError) throw error;
      authority.assertCurrent();
      return {
        ...this.uncertain(grant, reservation),
        ...(capture.execution ? { execution: capture.execution } : {}),
      };
    }
  }

  private async assertResultCurrent(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    evidence: ManagerPeerEvidence,
    authority: ManagerPeerAuthority,
    capture: OperationCapture = {},
  ): Promise<void> {
    const assertPackets = () => {
      if (capture.reviewPacket)
        this.input.ports.assertReviewCurrent!(grant, capture.reviewPacket, authority);
      if (capture.executionPacket)
        this.input.ports.assertExecutionCurrent!(grant, capture.executionPacket, authority);
    };
    assertPackets();
    if (
      payload.operation !== "acceptSubgraph" &&
      payload.operation !== "resumeSubgraph" &&
      payload.operation !== "acceptReview" &&
      payload.operation !== "resumeReview" &&
      payload.operation !== "applyExecutionPlan" &&
      payload.operation !== "retireDelegation" &&
      payload.operation !== "cancel" &&
      payload.operation !== "issuerLease"
    ) {
      await this.input.ports.assertEvidenceCurrent!(grant, payload, evidence, authority);
      // The lane or a packet can be revoked while the evidence fence is awaited.
      assertPackets();
    }
    authority.assertCurrent();
  }

  disconnect(socket: object): void {
    this.disconnected.add(socket);
    this.challenges.delete(socket);
    this.authenticated.delete(socket);
    for (const [grantId, active] of this.latestAuthenticated)
      if (active.socket === socket) {
        this.latestAuthenticated.delete(grantId);
      }
    for (const [grantId, lease] of this.leases)
      if (lease.socket === socket) this.clearLease(grantId, true, lease);
  }

  revoke(grantId: string): void {
    const previous = this.input.store.get(grantId);
    const grant = this.input.store.revoke(grantId);
    const hadLease = this.leases.has(grantId);
    const latest = this.latestAuthenticated.get(grantId);
    if (latest) this.authenticated.get(latest.socket)?.delete(grantId);
    this.latestAuthenticated.delete(grantId);
    this.sourceFrontiers.delete(grantId);
    this.clearLease(grantId, true);
    if (grant && previous?.state === "active" && !hadLease) this.input.ports.suspended?.(grant);
  }

  revokeAffected(selector: Parameters<ManagerPeerStore["findAffected"]>[0]): void {
    for (const grant of this.input.store.findAffected(selector)) this.revoke(grant.binding.grantId);
  }

  close(): void {
    if (this.closed) return;
    for (const grantId of this.leases.keys()) this.clearLease(grantId, true);
    this.challenges.clear();
    this.authenticated = new WeakMap();
    this.latestAuthenticated.clear();
    this.sourceFrontiers.clear();
    this.closed = true;
    // Composition owns the injected store and closes it after the service.
  }
}

export function createManagerPeerService<TrustedContext>(
  input: ConstructorParameters<typeof ManagerPeerService<TrustedContext>>[0],
): ManagerPeerService<TrustedContext> {
  return new ManagerPeerService(input);
}

export function managerPeerChallengeRequest(
  binding: ManagerPeerBinding,
  requestId: string,
  payload: ManagerPeerPayload,
  execution?: ManagerPeerExecutionRef,
): ManagerPeerChallengeRequest {
  if (
    execution &&
    payload.execution &&
    managerPeerDigest(execution) !== managerPeerDigest(payload.execution)
  )
    throw new ManagerPeerError("MANAGER_PEER_SCOPE_INVALID");
  return ManagerPeerChallengeRequestSchema.parse({
    version: 1,
    binding,
    requestId,
    operation: payload.operation,
    payloadDigest: managerPeerPayloadDigest(payload),
    ...(execution || payload.execution ? { execution: execution ?? payload.execution } : {}),
  });
}
