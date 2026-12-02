import type { ProviderInstructionDelivery } from "../provider-instruction-delivery/index.js";
import type {
  RunEvidenceScope,
  RunEvidenceSource,
  EvidenceFreshness,
} from "../../verification/run-evidence/index.js";
export const providerCapabilities = [
  "instructions",
  "instruction-consumption",
  "tools",
  "permissions",
  "review",
  "goals",
  "context-usage",
  "compaction",
] as const;
export type ProviderCapability = (typeof providerCapabilities)[number];
export interface ProviderRuntimeIdentity {
  provider: string;
  runtimeId: string;
  version: string | null;
  sessionId: string;
  configurationRevision: string;
}
export interface ProviderCapabilityEvidence {
  scope: RunEvidenceScope;
  source: RunEvidenceSource;
  runtime: ProviderRuntimeIdentity;
  capability: ProviderCapability;
  stage: "configured" | "delivered" | "observed";
  status: "supported" | "unsupported" | "unknown";
  referenceId: string;
  observedAt: string | null;
  origin: "runtime" | "instruction-transport" | "installed-diagnostic";
  diagnostic: string | null;
}
export interface ProviderCapabilityReport {
  capability: ProviderCapability;
  configured: "supported" | "unsupported" | "unknown";
  delivered: "supported" | "unsupported" | "unknown";
  observed: "supported" | "unsupported" | "unknown";
  freshness: EvidenceFreshness;
  evidence: ProviderCapabilityEvidence[];
  diagnosticAvailable: boolean;
  blocker: string | null;
}
export interface ProviderConformanceReport {
  version: 1;
  scope: RunEvidenceScope;
  source: RunEvidenceSource;
  runtime: ProviderRuntimeIdentity | null;
  observedAt: string;
  capabilities: ProviderCapabilityReport[];
  diagnostic: string | null;
}
/** Captures an already loaded runtime. The object token never leaves the host. */
export interface ProviderRuntimeBinding {
  identity: ProviderRuntimeIdentity;
  token: object;
  current(): boolean;
  instructions?: ProviderInstructionDelivery;
  evidence: readonly ProviderCapabilityEvidence[];
  /** Read-only diagnostics supported by this exact installed session/API. */
  diagnostics: readonly ProviderCapability[];
  diagnose?(
    capability: ProviderCapability,
    assertCurrent: () => void,
    signal: AbortSignal,
  ): Promise<readonly ProviderCapabilityEvidence[]>;
}
export interface ProviderConformancePorts {
  authorize(scope: RunEvidenceScope): Promise<boolean>;
  current(scope: RunEvidenceScope): boolean;
  source(scope: RunEvidenceScope): Promise<RunEvidenceSource>;
  /** Does not initialize, start, resume, switch accounts or run inference. */
  runtime(scope: RunEvidenceScope): Promise<ProviderRuntimeBinding | null>;
  now?(): Date;
}
export class ProviderConformanceError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "ProviderConformanceError";
  }
}
