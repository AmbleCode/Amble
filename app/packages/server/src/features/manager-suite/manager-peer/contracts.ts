import type {
  ManagerPeerBinding,
  ManagerPeerEnrollment,
  ManagerPeerEvidence,
  ManagerPeerPayload,
  ManagerPeerProof,
  ManagerPeerChallenge,
} from "@getpaseo/protocol/manager-peer";
import type { ManagerPeerReviewDispatch } from "../manager-peer-evidence/index.js";
import type {
  ManagerPeerCurrentExecution,
  ManagerPeerExecutionNativePorts,
} from "../manager-peer-execution/index.js";
import type { ManagerPeerExecutionControlPacket } from "../manager-peer-execution/index.js";

export interface ManagerPeerPrincipalReference {
  principalId: string;
  /** Scoped identity/role/required placement authority. Not the global pairing generation. */
  generation: string;
}

export interface ManagerPeerEnrollmentReceipt {
  sourceIssuer: ManagerPeerPrincipalReference;
  targetPrincipal: ManagerPeerPrincipalReference;
}

export interface ManagerPeerGrant {
  binding: ManagerPeerBinding;
  enrollment: ManagerPeerEnrollment;
  receipt: ManagerPeerEnrollmentReceipt;
  state: "active" | "revoked";
}

export interface ManagerPeerCurrentAuthority {
  /** Throws on any relevant change since the asynchronous check, without awaiting. */
  assertCurrent(): void;
}

export interface ManagerPeerEnrollmentAuthorization
  extends ManagerPeerEnrollmentReceipt, ManagerPeerCurrentAuthority {}

/** Created only after native-key verification on this exact pinned encrypted socket. */
export interface ManagerPeerSourceObservation extends ManagerPeerCurrentAuthority {
  challenge: ManagerPeerChallenge;
}

export interface ManagerPeerAuthority {
  grant: ManagerPeerGrant;
  reservationId: string;
  requestId: string;
  /** Set for a read of finished, digest-bound content: no live issuer lease is required or implied. */
  finishedRead?: true;
  assertCurrent(): void;
}

export interface ManagerPeerPorts<
  TrustedContext = unknown,
> extends ManagerPeerExecutionNativePorts {
  /** Native authenticated enrollment context + verified source human receipt; wire approval is insufficient. */
  verifyEnrollment(
    enrollment: ManagerPeerEnrollment,
    context: TrustedContext,
  ): Promise<ManagerPeerEnrollmentAuthorization>;
  currentTarget(grant: ManagerPeerGrant): Promise<ManagerPeerCurrentAuthority>;
  /** Actual approving issuer/task approval; may use a proven live source socket. Never trust payload metadata alone. */
  currentSource(
    grant: ManagerPeerGrant,
    socket: object,
    observation: ManagerPeerSourceObservation,
  ): Promise<ManagerPeerCurrentAuthority>;
  /** Current SOURCE-global native plan, including knowledge-only grants. Never infer it from enrollment. */
  currentExecution?(
    grant: ManagerPeerGrant,
    authority: ManagerPeerAuthority,
  ): Promise<ManagerPeerCurrentExecution>;
  /** Actual owner association/plan/queue composition; packet and control are both proof bound. */
  executeExecution?(
    grant: ManagerPeerGrant,
    packet: ManagerPeerExecutionControlPacket,
    authority: ManagerPeerAuthority,
    payload: Extract<
      ManagerPeerPayload,
      {
        operation:
          | "applyExecutionPlan"
          | "acceptSubgraph"
          | "resumeSubgraph"
          | "acceptReview"
          | "resumeReview";
      }
    >,
  ): Promise<ManagerPeerEvidence>;
  execute?(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    authority: ManagerPeerAuthority,
  ): Promise<ManagerPeerEvidence>;
  executeReview?(
    grant: ManagerPeerGrant,
    packet: ManagerPeerReviewDispatch,
    authority: ManagerPeerAuthority,
    /** Exact proof-bound control; resume must use the existing cancelled-proven unstarted queue identity. */
    payload: Extract<ManagerPeerPayload, { operation: "acceptReview" | "resumeReview" }>,
  ): Promise<ManagerPeerEvidence>;
  /** Required synchronous current native association/source-global task/result/output/inspection fence. */
  assertReviewCurrent?(
    grant: ManagerPeerGrant,
    packet: ManagerPeerReviewDispatch,
    authority: ManagerPeerAuthority,
  ): void;
  /** Read-only lookup of the exact existing mutation reservation after an unknown acknowledgement. */
  reconcile?(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    authority: ManagerPeerAuthority,
  ): Promise<ManagerPeerEvidence | undefined>;
  readEvidence?(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    authority: ManagerPeerAuthority,
  ): Promise<ManagerPeerEvidence>;
  /**
   * Required final native association/task/file/source snapshot fence for every evidence read. A
   * review read queues a settled timeline read, so callers must await it and treat a rejection as
   * refusing the evidence.
   */
  assertEvidenceCurrent?(
    grant: ManagerPeerGrant,
    payload: ManagerPeerPayload,
    evidence: ManagerPeerEvidence,
    authority: ManagerPeerAuthority,
  ): Promise<void>;
  /** Called on disconnect/revocation/expiry to pause/cancel affected existing queue work. */
  suspended?(grant: ManagerPeerGrant): void;
}

export interface ManagerPeerProofPort {
  prove(challenge: ManagerPeerChallenge): Promise<ManagerPeerProof>;
  verify(challenge: ManagerPeerChallenge, proof: ManagerPeerProof): Promise<boolean>;
}
