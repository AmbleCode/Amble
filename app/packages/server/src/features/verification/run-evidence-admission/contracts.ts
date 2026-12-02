import type { ProjectReviewSourceAccess } from "../../review/project-review/index.js";
import type { RunEvidenceScope, RunEvidenceSource } from "../run-evidence/index.js";

/** Host-only foreground admission identity. Never passed to a provider or serialized. */
export interface RunEvidenceAdmissionInput {
  agentId: string;
  workspaceId: string | undefined;
  cwd: string;
  provider: string;
  session: object;
  runToken: string;
  clientMessageId: string | null;
  taskMode: string | null;
  settled: Promise<void>;
  /** Existing pending-run, session, placement and request permission authority. */
  assertCurrent(): void;
}
export interface RunEvidenceAdmissionAccess extends ProjectReviewSourceAccess {
  computerId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  /** Optional existing owner's synchronous source/policy generation fence. */
  sourceCurrent?(source: RunEvidenceSource): boolean;
}
export interface RunEvidenceAdmissionLease {
  /** Synchronous final guard; it must not perform source or provider IO. */
  assertCurrent(): void;
  /** Actual successful native start acknowledgement only, never a timestamp join. */
  accept(nativeTurnId: string): void;
  reject(): void;
}
export interface RunEvidenceAdmissionPort {
  prepare(input: RunEvidenceAdmissionInput): Promise<RunEvidenceAdmissionLease | null>;
  lookup?(query: RunEvidenceAdmissionLookup): RunEvidenceSource | null;
  readBinding?(
    query: Omit<RunEvidenceAdmissionLookup, "nativeRunToken">,
  ): RunEvidenceAdmissionBinding | null;
}
export interface RunEvidenceAdmissionPorts {
  /** Existing registry, filesystem gateway and grant owners. Null means unavailable. */
  resolve(input: RunEvidenceAdmissionInput): Promise<RunEvidenceAdmissionAccess | null>;
  readSource?(access: ProjectReviewSourceAccess, signal?: AbortSignal): Promise<RunEvidenceSource>;
}
export interface RunEvidenceAdmissionLookup {
  scope: RunEvidenceScope;
  root: string;
  provider: string;
  session: object;
  nativeRunToken: string;
  nativeTurnId: string;
  clientMessageId: string | null;
}
export type RunEvidenceAdmissionBinding = Pick<
  RunEvidenceAdmissionLookup,
  "nativeRunToken" | "nativeTurnId" | "clientMessageId"
>;
export class RunEvidenceAdmissionError extends Error {
  constructor(
    public readonly code: "RUN_EVIDENCE_ADMISSION_DENIED" | "RUN_EVIDENCE_ADMISSION_SCOPE_CHANGED",
  ) {
    super(code);
    this.name = "RunEvidenceAdmissionError";
  }
}
