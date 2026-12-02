import type { ProviderInstructionDelivery } from "../provider-instruction-delivery/index.js";
import { sameEvidenceSource, sameRunScope } from "../../verification/run-evidence/index.js";
import type { RunEvidenceScope, RunEvidenceSource } from "../../verification/run-evidence/index.js";
import {
  providerCapabilities,
  type ProviderCapabilityEvidence,
  type ProviderCapabilityReport,
  type ProviderRuntimeIdentity,
} from "./contracts.js";
export function sameProviderRuntime(
  a: ProviderRuntimeIdentity,
  b: ProviderRuntimeIdentity,
): boolean {
  return (
    a.provider === b.provider &&
    a.runtimeId === b.runtimeId &&
    a.version === b.version &&
    a.sessionId === b.sessionId &&
    a.configurationRevision === b.configurationRevision
  );
}
/** A transport report qualifies configuration/delivery only, never model consumption. */
export function instructionTransportEvidence(
  scope: RunEvidenceScope,
  source: RunEvidenceSource,
  runtime: ProviderRuntimeIdentity,
  report: ProviderInstructionDelivery,
): ProviderCapabilityEvidence[] {
  return [
    {
      scope: { ...scope },
      source: { ...source },
      runtime: { ...runtime },
      capability: "instructions",
      stage: report.status === "provider-owned" ? "delivered" : "configured",
      status: report.status === "unsupported" ? "unsupported" : "supported",
      referenceId: `instruction-transport-v${report.version}:${report.channel}`,
      observedAt: null,
      origin: "instruction-transport",
      diagnostic: report.diagnostic ?? null,
    },
  ];
}
function capabilityFreshness(
  candidates: ProviderCapabilityEvidence[],
  exact: ProviderCapabilityEvidence[],
  qualified: ProviderCapabilityEvidence[],
  source: RunEvidenceSource,
  runtime: ProviderRuntimeIdentity,
): ProviderCapabilityReport["freshness"] {
  if (candidates.length === 0) return "missing";
  if (exact.length === 0) return "stale";
  if (
    source.revision === null ||
    source.policyRevision === null ||
    runtime.version === null ||
    qualified.length !== exact.length
  )
    return "unknown";
  return "current";
}
function capabilityBlocker(
  freshness: ProviderCapabilityReport["freshness"],
  runtime: ProviderRuntimeIdentity,
  observed: ProviderCapabilityReport["observed"],
) {
  if (freshness === "stale") return "PROVIDER_CONFORMANCE_EVIDENCE_STALE";
  if (runtime.version === null) return "PROVIDER_CONFORMANCE_RUNTIME_VERSION_UNKNOWN";
  if (observed === "unknown") return "PROVIDER_CONFORMANCE_OBSERVATION_MISSING";
  return null;
}
export function qualifyProviderCapabilities(
  scope: RunEvidenceScope,
  source: RunEvidenceSource,
  runtime: ProviderRuntimeIdentity,
  evidence: readonly ProviderCapabilityEvidence[],
  diagnostics: readonly string[],
): ProviderCapabilityReport[] {
  return providerCapabilities.map((capability) => {
    const candidates = evidence.filter((item) => item.capability === capability);
    const exact = candidates.filter(
      (item) =>
        sameRunScope(item.scope, scope) &&
        sameEvidenceSource(item.source, source) &&
        sameProviderRuntime(item.runtime, runtime),
    );
    const qualified = exact.filter(
      (item) =>
        item.stage !== "observed" ||
        (runtime.version !== null &&
          item.observedAt !== null &&
          item.origin !== "instruction-transport"),
    );
    const stage = (
      name: ProviderCapabilityEvidence["stage"],
    ): ProviderCapabilityReport["observed"] => {
      const facts = qualified.filter((item) => item.stage === name);
      // Conflicting evidence is explicitly unresolved; order cannot turn it into success.
      const statuses = new Set(facts.map((item) => item.status));
      return statuses.size === 1 ? facts[0]!.status : "unknown";
    };
    const freshness = capabilityFreshness(candidates, exact, qualified, source, runtime);
    return {
      capability,
      configured: stage("configured"),
      delivered: stage("delivered"),
      observed: stage("observed"),
      freshness,
      evidence: structuredClone(exact),
      diagnosticAvailable: runtime.version !== null && diagnostics.includes(capability),
      blocker: capabilityBlocker(freshness, runtime, stage("observed")),
    };
  });
}
